/**
 * Retriever tests
 *
 * Unit tests: mock the EmbeddingProvider — no DB or API key needed.
 * Integration tests: require a running Postgres (Docker) AND a VOYAGE_API_KEY.
 *   Skipped automatically when either is missing.
 *
 * To run locally with full integration coverage:
 *   docker compose up -d
 *   DATABASE_URL=postgres://pgsage:pgsage@localhost:5433/pgsage \
 *   VOYAGE_API_KEY=your-key \
 *     pnpm --filter @pgsage/core exec vitest run src/retriever
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { introspect } from "../introspector/index.js";
import {
  describeColumn,
  describeTable,
  indexSchema,
  retrieve,
} from "./index.js";
import type { EmbeddingProvider, EmbeddingResult } from "../embeddings/types.js";
import type { IntrospectedSchema, IntrospectedTable } from "../introspector/index.js";
import { VoyageEmbeddingProvider } from "../embeddings/voyage.js";

const { Pool } = pg;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DB_URL =
  process.env["DATABASE_URL"] ?? "postgres://pgsage:pgsage@localhost:5433/pgsage";
const VOYAGE_API_KEY = process.env["VOYAGE_API_KEY"] ?? "";

function makeProvider(dims = 1024): EmbeddingProvider {
  const embed = vi.fn(
    (texts: string[]): Promise<EmbeddingResult> =>
      Promise.resolve({
        embeddings: texts.map((_, i) =>
          Array.from({ length: dims }, (__, d) => (i + d) * 0.001),
        ),
        totalTokens: texts.length * 10,
        model: "mock-model",
      }),
  );
  return { embed, dimensions: dims, modelId: "mock-model" };
}

/** Minimal IntrospectedTable factory for unit tests. */
function makeTable(overrides: Partial<IntrospectedTable> = {}): IntrospectedTable {
  return {
    name: "album",
    schema: "chinook",
    tableType: "table",
    columns: [
      {
        name: "album_id",
        dataType: "integer",
        udtName: "int4",
        isNullable: false,
        defaultValue: null,
        ordinalPosition: 1,
        isPrimaryKey: true,
        comment: null,
      },
      {
        name: "title",
        dataType: "character varying",
        udtName: "varchar",
        isNullable: false,
        defaultValue: null,
        ordinalPosition: 2,
        isPrimaryKey: false,
        comment: null,
      },
      {
        name: "artist_id",
        dataType: "integer",
        udtName: "int4",
        isNullable: false,
        defaultValue: null,
        ordinalPosition: 3,
        isPrimaryKey: false,
        comment: null,
      },
    ],
    primaryKey: ["album_id"],
    foreignKeys: [
      {
        constraintName: "album_artist_id_fkey",
        columns: ["artist_id"],
        referencedSchema: "chinook",
        referencedTable: "artist",
        referencedColumns: ["artist_id"],
      },
    ],
    indexes: [],
    uniqueConstraints: [],
    checkConstraints: [],
    estimatedRowCount: 347,
    comment: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Unit tests — describeTable / describeColumn
// ---------------------------------------------------------------------------

describe("describeTable()", () => {
  const table = makeTable();

  it("includes schema and table name", () => {
    const text = describeTable(table);
    expect(text).toContain("chinook.album");
  });

  it("includes TABLE type", () => {
    const text = describeTable(table);
    expect(text).toContain("TABLE");
  });

  it("includes row estimate", () => {
    const text = describeTable(table);
    expect(text).toContain("347");
  });

  it("includes all column names", () => {
    const text = describeTable(table);
    expect(text).toContain("album_id");
    expect(text).toContain("title");
    expect(text).toContain("artist_id");
  });

  it("marks the PK column", () => {
    const text = describeTable(table);
    expect(text).toContain("PK");
  });

  it("includes FK reference", () => {
    const text = describeTable(table);
    expect(text).toContain("chinook.artist");
  });

  it("includes table comment when present", () => {
    const withComment = makeTable({ comment: "Stores music albums" });
    const text = describeTable(withComment);
    expect(text).toContain("Stores music albums");
  });

  it("produces VIEW type for views", () => {
    const view = makeTable({ tableType: "view" });
    const text = describeTable(view);
    expect(text).toContain("VIEW");
  });

  it("omits row estimate for unanalyzed table (estimatedRowCount = -1)", () => {
    const unanalyzed = makeTable({ estimatedRowCount: -1 });
    const text = describeTable(unanalyzed);
    expect(text).not.toContain("-1");
  });
});

describe("describeColumn()", () => {
  const table = makeTable();

  it("includes schema.table.column path", () => {
    const text = describeColumn(table, 1); // title
    expect(text).toContain("chinook.album.title");
  });

  it("includes data type", () => {
    const text = describeColumn(table, 1);
    expect(text).toContain("character varying");
  });

  it("marks NOT NULL columns", () => {
    const text = describeColumn(table, 1); // title is NOT NULL
    expect(text).toContain("NOT NULL");
  });

  it("marks PK columns", () => {
    const text = describeColumn(table, 0); // album_id is PK
    expect(text).toContain("PRIMARY KEY");
  });

  it("includes FK reference for FK columns", () => {
    const text = describeColumn(table, 2); // artist_id has FK
    expect(text).toContain("chinook.artist");
  });

  it("includes column comment when present", () => {
    const tableWithComment = makeTable();
    tableWithComment.columns[1]!.comment = "The album title";
    const text = describeColumn(tableWithComment, 1);
    expect(text).toContain("The album title");
  });
});

// ---------------------------------------------------------------------------
// Unit tests — indexSchema (mock provider, no DB)
// ---------------------------------------------------------------------------

describe("indexSchema() — unit (mock DB)", () => {
  it("calls provider.embed with inputType 'document'", async () => {
    // We skip the actual DB write and just test the provider call shape
    const provider = makeProvider();
    const schema: IntrospectedSchema = {
      tables: [makeTable()],
      enums: [],
    };

    // Intercept pool.connect() to return a mock client
    const mockClient = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      release: vi.fn(),
    };
    const mockPool = {
      connect: vi.fn().mockResolvedValue(mockClient),
    } as unknown as InstanceType<typeof Pool>;

    await indexSchema(mockPool, schema, provider);

    // provider.embed is a vi.fn() from makeProvider(); cast to access mock state
    const embedMock = provider.embed as ReturnType<typeof vi.fn>;
    expect(embedMock).toHaveBeenCalledWith(expect.any(Array), "document");
  });

  it("generates 1 table chunk + N column chunks per table", async () => {
    const provider = makeProvider();
    const schema: IntrospectedSchema = {
      tables: [makeTable()], // 1 table with 3 columns
      enums: [],
    };

    const insertedTexts: string[] = [];
    const mockClient = {
      query: vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
        if (typeof sql === "string" && sql.includes("INSERT")) {
          insertedTexts.push(params?.[2] as string); // content is $3
        }
        return Promise.resolve({ rows: [] });
      }),
      release: vi.fn(),
    };
    const mockPool = {
      connect: vi.fn().mockResolvedValue(mockClient),
    } as unknown as InstanceType<typeof Pool>;

    const result = await indexSchema(mockPool, schema, provider);

    // 1 table + 3 columns = 4 chunks
    expect(result.rowsUpserted).toBe(4);
    expect(insertedTexts).toHaveLength(4);
  });

  function recordingPool() {
    const calls: { sql: string; params?: unknown[] }[] = [];
    const client = {
      query: vi.fn((sql: string, params?: unknown[]) => {
        calls.push({ sql, params });
        return Promise.resolve({ rows: [], rowCount: 2 });
      }),
      release: vi.fn(),
    };
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as InstanceType<
      typeof Pool
    >;
    return { pool, calls };
  }

  it("indexes only allowlisted tables when `tables` is set", async () => {
    const provider = makeProvider();
    const schema: IntrospectedSchema = {
      tables: [
        makeTable(),
        makeTable({ schema: "public", name: "schema_embeddings" }),
      ],
      enums: [],
    };
    const { pool, calls } = recordingPool();

    const result = await indexSchema(pool, schema, provider, { tables: ["chinook.album"] });

    const refs = calls.filter((c) => c.sql.includes("INSERT")).map((c) => c.params?.[1]);
    expect(result.rowsUpserted).toBe(4);
    expect(refs.every((r) => String(r).startsWith("chinook.album"))).toBe(true);
  });

  it("throws when an allowlisted table is missing from the schema", async () => {
    const provider = makeProvider();
    const schema: IntrospectedSchema = { tables: [makeTable()], enums: [] };
    const { pool } = recordingPool();

    await expect(
      indexSchema(pool, schema, provider, { tables: ["chinook.album", "public.missing"] }),
    ).rejects.toThrow(/public\.missing/);
  });

  it("prunes rows for objects that were not indexed when `prune` is set", async () => {
    const provider = makeProvider();
    const schema: IntrospectedSchema = { tables: [makeTable()], enums: [] };
    const { pool, calls } = recordingPool();

    const result = await indexSchema(pool, schema, provider, { prune: true });

    const del = calls.find((c) => c.sql.includes("DELETE FROM schema_embeddings"));
    expect(del).toBeDefined();
    expect(del!.params?.[0]).toEqual([
      "chinook.album",
      "chinook.album.album_id",
      "chinook.album.title",
      "chinook.album.artist_id",
    ]);
    expect(result.rowsDeleted).toBe(2);
  });

  it("does not delete anything without `prune`", async () => {
    const provider = makeProvider();
    const schema: IntrospectedSchema = { tables: [makeTable()], enums: [] };
    const { pool, calls } = recordingPool();

    const result = await indexSchema(pool, schema, provider);

    expect(calls.some((c) => c.sql.includes("DELETE"))).toBe(false);
    expect(result.rowsDeleted).toBe(0);
  });

  it("returns zero for empty schema", async () => {
    const provider = makeProvider();
    const emptySchema: IntrospectedSchema = { tables: [], enums: [] };
    const mockPool = {} as unknown as InstanceType<typeof Pool>;

    const result = await indexSchema(mockPool, emptySchema, provider);
    expect(result.rowsUpserted).toBe(0);
    expect(result.rowsDeleted).toBe(0);
    expect(result.totalTokens).toBe(0);
    const embedMock = provider.embed as ReturnType<typeof vi.fn>;
    expect(embedMock).not.toHaveBeenCalled();
  });
});

describe("retrieve() — unit (mock provider, mock DB)", () => {
  it("calls provider.embed with inputType 'query'", async () => {
    const provider = makeProvider();
    const mockPool = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    } as unknown as InstanceType<typeof Pool>;

    await retrieve(mockPool, "what is the median income?", provider);

    const embedMock = provider.embed as ReturnType<typeof vi.fn>;
    expect(embedMock).toHaveBeenCalledWith(
      ["what is the median income?"],
      "query",
    );
  });

  it("passes topK to pool.query as $2", async () => {
    const provider = makeProvider();
    let capturedParams: unknown[] = [];
    const mockPool = {
      query: vi.fn().mockImplementation((_sql: string, params: unknown[]) => {
        capturedParams = params;
        return Promise.resolve({ rows: [] });
      }),
    } as unknown as InstanceType<typeof Pool>;

    await retrieve(mockPool, "question", provider, { topK: 5 });

    expect(capturedParams[1]).toBe(5);
  });

  it("returns empty array when DB has no embeddings", async () => {
    const provider = makeProvider();
    const mockPool = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    } as unknown as InstanceType<typeof Pool>;

    const results = await retrieve(mockPool, "question", provider);
    expect(results).toHaveLength(0);
  });

  it("maps DB rows to RetrievedSchemaChunk shape", async () => {
    const provider = makeProvider();
    const mockPool = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            id: "uuid-1",
            object_type: "table",
            object_ref: "chinook.album",
            content: "TABLE chinook.album...",
            score: "0.92",
          },
        ],
      }),
    } as unknown as InstanceType<typeof Pool>;

    const results = await retrieve(mockPool, "albums", provider);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: "uuid-1",
      objectType: "table",
      objectRef: "chinook.album",
      content: "TABLE chinook.album...",
      score: 0.92,
    });
  });
});

// ---------------------------------------------------------------------------
// Integration tests — require Docker DB + VOYAGE_API_KEY
// ---------------------------------------------------------------------------

const CLEAR_CHINOOK_EMBEDDINGS = "DELETE FROM schema_embeddings WHERE object_ref LIKE 'chinook.%'";

describe("retriever — integration (Docker + Voyage API)", () => {
  let pool: InstanceType<typeof Pool>;
  let chinookSchema: IntrospectedSchema;
  let dbAvailable = true;
  let apiAvailable = true;

  beforeAll(async () => {
    if (!VOYAGE_API_KEY) {
      apiAvailable = false;
      return;
    }

    pool = new Pool({ connectionString: DB_URL, connectionTimeoutMillis: 3_000 });
    try {
      const client = await pool.connect();
      client.release();
    } catch {
      dbAvailable = false;
      await pool.end().catch(() => undefined);
      return;
    }

    // Only touch chinook rows: DATABASE_URL may point at a dev database whose
    // real (Census) embeddings must survive the test run.
    await pool.query(CLEAR_CHINOOK_EMBEDDINGS);

    chinookSchema = await introspect(pool, { schemas: ["chinook"] });
  }, 20_000);

  afterAll(async () => {
    if (dbAvailable && apiAvailable) {
      await pool.query(CLEAR_CHINOOK_EMBEDDINGS).catch(() => undefined);
    }
    await pool?.end().catch(() => undefined);
  });

  beforeEach(() => {
    if (!dbAvailable || !apiAvailable) {
      console.warn(
        "Skipping integration test — DB or VOYAGE_API_KEY not available",
      );
    }
  });

  it("indexSchema populates schema_embeddings with correct row count", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const result = await indexSchema(pool, chinookSchema, provider);

    // 11 tables + their total column count
    const totalCols = chinookSchema.tables.reduce(
      (sum, t) => sum + t.columns.length,
      0,
    );
    expect(result.rowsUpserted).toBe(11 + totalCols);
    expect(result.totalTokens).toBeGreaterThan(0);
  }, 60_000);

  it("indexSchema is idempotent (same row count after second call)", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const first = await indexSchema(pool, chinookSchema, provider);
    const second = await indexSchema(pool, chinookSchema, provider);

    expect(first.rowsUpserted).toBe(second.rowsUpserted);

    const { rows } = await pool.query<{ count: string }>(
      "SELECT count(*)::text FROM schema_embeddings WHERE object_ref LIKE 'chinook.%'",
    );
    expect(Number(rows[0]!.count)).toBe(first.rowsUpserted);
  }, 60_000);

  it("retrieve returns chinook.album in top results for 'albums by artist'", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const results = await retrieve(pool, "albums by artist", provider, { topK: 5 });

    const refs = results.map((r) => r.objectRef);
    expect(refs.some((r) => r.includes("album"))).toBe(true);
    expect(refs.some((r) => r.includes("artist"))).toBe(true);
  }, 30_000);

  it("retrieve returns invoice-related tables for 'customer invoices'", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const results = await retrieve(pool, "customer invoices", provider, { topK: 8 });

    const refs = results.map((r) => r.objectRef);
    expect(refs.some((r) => r.includes("invoice"))).toBe(true);
    expect(refs.some((r) => r.includes("customer"))).toBe(true);
  }, 30_000);

  it("retrieve returns genre/media results for 'track genre and media type'", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const results = await retrieve(pool, "track genre and media type", provider, {
      topK: 8,
    });

    const refs = results.map((r) => r.objectRef);
    expect(refs.some((r) => r.includes("genre"))).toBe(true);
  }, 30_000);

  it("results are sorted by score descending", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const results = await retrieve(pool, "playlist tracks", provider, { topK: 10 });

    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1]!.score).toBeGreaterThanOrEqual(results[i]!.score);
    }
  }, 30_000);

  it("topK option limits result count", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const results = await retrieve(pool, "any table", provider, { topK: 3 });

    expect(results.length).toBeLessThanOrEqual(3);
  }, 30_000);

  it("objectTypes filter returns only specified types", async () => {
    if (!dbAvailable || !apiAvailable) return;

    const provider = new VoyageEmbeddingProvider({ apiKey: VOYAGE_API_KEY });
    const results = await retrieve(pool, "album", provider, {
      topK: 10,
      objectTypes: ["table"],
    });

    expect(results.every((r) => r.objectType === "table")).toBe(true);
  }, 30_000);
});
