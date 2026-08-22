/**
 * EmbeddingProvider — provider-agnostic interface for text embedding.
 *
 * The retriever depends on this interface rather than any concrete
 * implementation so that alternative providers (OpenAI, Cohere, local
 * models, etc.) can be substituted without modifying retriever logic.
 *
 * Contract:
 *  - embed() returns one embedding vector per input text, in the same order.
 *  - All vectors returned by a single provider instance have the same length
 *    (equal to `dimensions`).
 *  - inputType is a hint to the provider; providers that do not distinguish
 *    query vs document may safely ignore it.
 */

export type EmbeddingInputType = "query" | "document";

export interface EmbeddingResult {
  /** One float32 vector per input text, in input order. */
  embeddings: number[][];
  /** Total tokens consumed (for cost tracking / logging). */
  totalTokens: number;
  /** The model identifier that produced these embeddings. */
  model: string;
}

export interface EmbeddingProvider {
  /**
   * Embed one or more texts.
   *
   * @param texts      Non-empty array of strings to embed.
   * @param inputType  Optional hint: 'document' for corpus content,
   *                   'query' for user questions.  Allows providers like
   *                   Voyage to prepend retrieval-optimised prompts.
   */
  embed(this: void, texts: string[], inputType?: EmbeddingInputType): Promise<EmbeddingResult>;

  /** Number of dimensions in each returned vector. */
  readonly dimensions: number;

  /** Human-readable model identifier (e.g. 'voyage-4-lite'). */
  readonly modelId: string;
}
