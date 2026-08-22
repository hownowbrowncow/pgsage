import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoyageApiError, VoyageEmbeddingProvider } from "./voyage.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeEmbedding(index: number, dims = 1024): number[] {
  return Array.from({ length: dims }, (_, i) => (index + i) * 0.001);
}

function makeVoyageResponse(count: number, model = "voyage-4-lite") {
  return {
    object: "list",
    data: Array.from({ length: count }, (_, i) => ({
      object: "embedding",
      embedding: makeEmbedding(i),
      index: i,
    })),
    model,
    usage: { total_tokens: count * 10 },
  };
}

interface MockResponse {
  ok: boolean;
  status: number;
  body: unknown;
}

function mockFetch(responses: MockResponse[]) {
  let call = 0;
  return vi.fn(() => {
    const r = responses[call++] ?? responses.at(-1)!;
    return Promise.resolve({
      ok: r.ok,
      status: r.status,
      statusText: `HTTP ${r.status}`,
      json: () => Promise.resolve(r.body),
    } as unknown as Response);
  });
}

interface ParsedRequestBody {
  input: string[];
  model: string;
  input_type: string | null;
  truncation: boolean;
  output_dimension: number | null;
}

function parseRequestBody(init: RequestInit): ParsedRequestBody {
  return JSON.parse(init.body as string) as ParsedRequestBody;
}

// ---------------------------------------------------------------------------
// Constructor validation
// ---------------------------------------------------------------------------

describe("VoyageEmbeddingProvider — constructor", () => {
  it("throws if apiKey is empty", () => {
    expect(() => new VoyageEmbeddingProvider({ apiKey: "" })).toThrow("apiKey is required");
  });

  it("exposes modelId and dimensions with defaults", () => {
    const p = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    expect(p.modelId).toBe("voyage-4-lite");
    expect(p.dimensions).toBe(1024);
  });

  it("respects custom model and dimensions", () => {
    const p = new VoyageEmbeddingProvider({
      apiKey: "test-key",
      model: "voyage-4-large",
      dimensions: 2048,
    });
    expect(p.modelId).toBe("voyage-4-large");
    expect(p.dimensions).toBe(2048);
  });
});

// ---------------------------------------------------------------------------
// embed() — happy path
// ---------------------------------------------------------------------------

describe("VoyageEmbeddingProvider — embed()", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch([{ ok: true, status: 200, body: makeVoyageResponse(2) }]));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns embeddings in input order", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    const result = await provider.embed(["hello", "world"]);
    expect(result.embeddings).toHaveLength(2);
    expect(result.embeddings[0]).toHaveLength(1024);
  });

  it("returns correct token count and model", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    const result = await provider.embed(["hello", "world"]);
    expect(result.totalTokens).toBe(20); // 2 items × 10 tokens
    expect(result.model).toBe("voyage-4-lite");
  });

  it("returns empty result for empty input", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    const result = await provider.embed([]);
    expect(result.embeddings).toHaveLength(0);
    expect(result.totalTokens).toBe(0);
    // fetch should not be called for empty input
    expect(fetch).not.toHaveBeenCalled();
  });

  it("passes input_type=document for 'document' inputType", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    await provider.embed(["hello"], "document");
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = parseRequestBody(init as RequestInit);
    expect(body.input_type).toBe("document");
  });

  it("passes input_type=query for 'query' inputType", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    await provider.embed(["hello"], "query");
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = parseRequestBody(init as RequestInit);
    expect(body.input_type).toBe("query");
  });

  it("sends null input_type when inputType is omitted", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    await provider.embed(["hello"]);
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = parseRequestBody(init as RequestInit);
    expect(body.input_type).toBeNull();
  });

  it("forwards output_dimension to the API", async () => {
    const provider = new VoyageEmbeddingProvider({
      apiKey: "test-key",
      dimensions: 512,
    });
    await provider.embed(["hello"]);
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const body = parseRequestBody(init as RequestInit);
    expect(body.output_dimension).toBe(512);
  });

  it("sends the correct Authorization header", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "my-secret-key" });
    await provider.embed(["hello"]);
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: "Bearer my-secret-key",
    });
  });

  it("hits the default Voyage endpoint", async () => {
    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    await provider.embed(["hello"]);
    const [url] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
  });

  it("respects custom baseUrl", async () => {
    const provider = new VoyageEmbeddingProvider({
      apiKey: "test-key",
      baseUrl: "https://my-proxy.example.com/v1",
    });
    await provider.embed(["hello"]);
    const [url] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("https://my-proxy.example.com/v1/embeddings");
  });
});

// ---------------------------------------------------------------------------
// Batch chunking
// ---------------------------------------------------------------------------

describe("VoyageEmbeddingProvider — batch chunking", () => {
  it("splits texts into batches of maxTextsPerBatch", async () => {
    // 5 texts with batch size 2 → 3 requests
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { ok: true, status: 200, body: makeVoyageResponse(2) },
        { ok: true, status: 200, body: makeVoyageResponse(2) },
        { ok: true, status: 200, body: makeVoyageResponse(1) },
      ]),
    );

    const provider = new VoyageEmbeddingProvider({
      apiKey: "test-key",
      maxTextsPerBatch: 2,
    });
    const result = await provider.embed(["a", "b", "c", "d", "e"]);

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3);
    expect(result.embeddings).toHaveLength(5);
    expect(result.totalTokens).toBe(50); // 2+2+1 items × 10 tokens

    vi.unstubAllGlobals();
  });
});

// ---------------------------------------------------------------------------
// Retry logic
// ---------------------------------------------------------------------------

describe("VoyageEmbeddingProvider — retry logic", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries on 429 and succeeds on the next attempt", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { ok: false, status: 429, body: { detail: "rate limited" } },
        { ok: true, status: 200, body: makeVoyageResponse(1) },
      ]),
    );
    // Speed up retries in tests
    vi.useFakeTimers();

    const provider = new VoyageEmbeddingProvider({
      apiKey: "test-key",
      maxRetries: 3,
    });

    const promise = provider.embed(["hello"]);
    // Advance past the 1 s backoff
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    expect(result.embeddings).toHaveLength(1);
    vi.useRealTimers();
  });

  it("retries on 503 and succeeds", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { ok: false, status: 503, body: { detail: "service unavailable" } },
        { ok: true, status: 200, body: makeVoyageResponse(1) },
      ]),
    );
    vi.useFakeTimers();

    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key", maxRetries: 3 });
    const promise = provider.embed(["hello"]);
    await vi.runAllTimersAsync();
    await promise;

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("throws VoyageApiError immediately on 400 (non-retryable)", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([{ ok: false, status: 400, body: { detail: "bad request" } }]),
    );

    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    await expect(provider.embed(["hello"])).rejects.toThrow(VoyageApiError);
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("throws VoyageApiError after exhausting retries on 429", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([{ ok: false, status: 429, body: { detail: "rate limited" } }]),
    );
    vi.useFakeTimers();

    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key", maxRetries: 2 });

    // Wrap in a catch-first pattern so the rejection is handled before
    // runAllTimersAsync drains the microtask queue.
    const resultPromise = provider.embed(["hello"]).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result).toBeInstanceOf(VoyageApiError);
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("VoyageApiError carries status, detail, and attempt", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([{ ok: false, status: 401, body: { detail: "unauthorized" } }]),
    );

    const provider = new VoyageEmbeddingProvider({ apiKey: "bad-key" });
    let caught: VoyageApiError | undefined;
    try {
      await provider.embed(["hello"]);
    } catch (err) {
      caught = err as VoyageApiError;
    }

    expect(caught).toBeInstanceOf(VoyageApiError);
    expect(caught!.status).toBe(401);
    expect(caught!.detail).toBe("unauthorized");
    expect(caught!.attempt).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Response ordering
// ---------------------------------------------------------------------------

describe("VoyageEmbeddingProvider — response ordering", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sorts embeddings by index even if response is out of order", async () => {
    // Return data in reverse order
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          ok: true,
          status: 200,
          body: {
            object: "list",
            data: [
              { object: "embedding", embedding: makeEmbedding(1), index: 1 },
              { object: "embedding", embedding: makeEmbedding(0), index: 0 },
            ],
            model: "voyage-4-lite",
            usage: { total_tokens: 20 },
          },
        },
      ]),
    );

    const provider = new VoyageEmbeddingProvider({ apiKey: "test-key" });
    const result = await provider.embed(["first", "second"]);

    // First embedding should correspond to index 0 (makeEmbedding(0))
    expect(result.embeddings[0]![0]).toBeCloseTo(0);
    // Second embedding should correspond to index 1 (makeEmbedding(1))
    expect(result.embeddings[1]![0]).toBeCloseTo(0.001);
  });
});
