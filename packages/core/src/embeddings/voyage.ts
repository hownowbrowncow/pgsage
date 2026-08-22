/**
 * VoyageEmbeddingProvider
 *
 * Wraps the Voyage AI REST API (https://api.voyageai.com/v1/embeddings)
 * using the global fetch available in Node 22+.  No external dependencies.
 *
 * Key behaviours:
 *  - Batches large text arrays into configurable chunks to stay within
 *    Voyage's per-request token limits.
 *  - Retries 429 (rate-limit) and 5xx responses with exponential backoff.
 *  - Maps our EmbeddingInputType to Voyage's input_type param, which causes
 *    Voyage to prepend retrieval-optimised prompts server-side.
 *  - Passes output_dimension to enable Matryoshka truncation server-side.
 */

import type { EmbeddingInputType, EmbeddingProvider, EmbeddingResult } from "./types.js";

// ---------------------------------------------------------------------------
// Public config
// ---------------------------------------------------------------------------

export type VoyageModel =
  | "voyage-4-large"
  | "voyage-4"
  | "voyage-4-lite"
  | "voyage-4-nano"
  | (string & {}); // allow forward-compat with future model strings

export interface VoyageConfig {
  /** Voyage AI API key. Required. */
  apiKey: string;
  /** Model to use. Default: 'voyage-4-lite'. */
  model?: VoyageModel;
  /** API base URL. Default: 'https://api.voyageai.com/v1'. */
  baseUrl?: string;
  /**
   * Output embedding dimensions.
   * Voyage 4-series supports 256 | 512 | 1024 | 2048.
   * Default: 1024 (matches schema_embeddings column).
   */
  dimensions?: number;
  /**
   * Maximum number of texts per API request.
   * Voyage allows up to 1 000; we default to 128 to stay well under
   * the per-request token limits for all model tiers.
   */
  maxTextsPerBatch?: number;
  /**
   * Whether to truncate texts that exceed the model's context length.
   * Default: true.
   */
  truncation?: boolean;
  /**
   * Per-request timeout in milliseconds (via AbortSignal.timeout).
   * Default: 30 000 ms.
   */
  requestTimeoutMs?: number;
  /** Maximum retry attempts on 429 / 5xx responses. Default: 3. */
  maxRetries?: number;
}

// ---------------------------------------------------------------------------
// Internal Voyage API types
// ---------------------------------------------------------------------------

interface VoyageEmbeddingsRequest {
  input: string[];
  model: string;
  input_type?: "query" | "document" | null;
  truncation?: boolean;
  output_dimension?: number | null;
}

interface VoyageEmbeddingObject {
  object: "embedding";
  embedding: number[];
  index: number;
}

interface VoyageEmbeddingsResponse {
  object: "list";
  data: VoyageEmbeddingObject[];
  model: string;
  usage: { total_tokens: number };
}

interface VoyageErrorResponse {
  detail: string;
}

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

export class VoyageApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
    public readonly attempt: number,
  ) {
    super(`Voyage API error ${status}: ${detail} (attempt ${attempt})`);
    this.name = "VoyageApiError";
  }
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG = {
  model: "voyage-4-lite" as VoyageModel,
  baseUrl: "https://api.voyageai.com/v1",
  dimensions: 1024,
  maxTextsPerBatch: 128,
  truncation: true,
  requestTimeoutMs: 30_000,
  maxRetries: 3,
} as const;

export class VoyageEmbeddingProvider implements EmbeddingProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly _dimensions: number;
  private readonly maxTextsPerBatch: number;
  private readonly truncation: boolean;
  private readonly requestTimeoutMs: number;
  private readonly maxRetries: number;

  constructor(config: VoyageConfig) {
    if (!config.apiKey) throw new Error("VoyageEmbeddingProvider: apiKey is required");

    this.apiKey = config.apiKey;
    this.model = config.model ?? DEFAULT_CONFIG.model;
    this.baseUrl = config.baseUrl ?? DEFAULT_CONFIG.baseUrl;
    this._dimensions = config.dimensions ?? DEFAULT_CONFIG.dimensions;
    this.maxTextsPerBatch = config.maxTextsPerBatch ?? DEFAULT_CONFIG.maxTextsPerBatch;
    this.truncation = config.truncation ?? DEFAULT_CONFIG.truncation;
    this.requestTimeoutMs = config.requestTimeoutMs ?? DEFAULT_CONFIG.requestTimeoutMs;
    this.maxRetries = config.maxRetries ?? DEFAULT_CONFIG.maxRetries;
  }

  get dimensions(): number {
    return this._dimensions;
  }

  get modelId(): string {
    return this.model;
  }

  async embed(texts: string[], inputType?: EmbeddingInputType): Promise<EmbeddingResult> {
    if (texts.length === 0) {
      return { embeddings: [], totalTokens: 0, model: this.model };
    }

    // Split into batches
    const batches = chunk(texts, this.maxTextsPerBatch);
    const allEmbeddings: number[][] = [];
    let totalTokens = 0;
    let resolvedModel = this.model;

    for (const batch of batches) {
      const result = await this.embedBatch(batch, inputType);
      allEmbeddings.push(...result.embeddings);
      totalTokens += result.totalTokens;
      resolvedModel = result.model;
    }

    return { embeddings: allEmbeddings, totalTokens, model: resolvedModel };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async embedBatch(
    texts: string[],
    inputType?: EmbeddingInputType,
  ): Promise<EmbeddingResult> {
    const body: VoyageEmbeddingsRequest = {
      input: texts,
      model: this.model,
      input_type: inputType ?? null,
      truncation: this.truncation,
      output_dimension: this._dimensions,
    };

    let lastError: VoyageApiError | undefined;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await fetch(`${this.baseUrl}/embeddings`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        });

        if (response.ok) {
          const json = (await response.json()) as VoyageEmbeddingsResponse;
          // Sort by index to ensure order matches input (Voyage guarantees
          // this, but we sort defensively).
          const sorted = [...json.data].sort((a, b) => a.index - b.index);
          return {
            embeddings: sorted.map((d) => d.embedding),
            totalTokens: json.usage.total_tokens,
            model: json.model,
          };
        }

        // Parse the error body
        const errBody = (await response.json().catch(() => ({
          detail: response.statusText,
        }))) as VoyageErrorResponse;
        lastError = new VoyageApiError(response.status, errBody.detail, attempt);

        // Only retry on rate-limit or server errors
        if (!isRetryable(response.status)) throw lastError;

        // Exponential backoff: 1 s, 2 s, 4 s, …
        if (attempt < this.maxRetries) {
          await sleep(Math.pow(2, attempt - 1) * 1_000);
        }
      } catch (err) {
        if (err instanceof VoyageApiError) throw err;
        // Network / timeout errors — wrap and rethrow on final attempt
        if (attempt === this.maxRetries) {
          throw new Error(
            `Voyage API request failed after ${attempt} attempt(s): ${String(err)}`,
            { cause: err },
          );
        }
        await sleep(Math.pow(2, attempt - 1) * 1_000);
      }
    }

    // Exhausted retries
    throw lastError ?? new Error("Voyage API: exhausted retries with no error recorded");
  }
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function chunk<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}
