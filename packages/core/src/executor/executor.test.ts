import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createExecutor } from "./index.js";
import type pg from "pg";

// ---------------------------------------------------------------------------
// Mock client / pool helpers
// ---------------------------------------------------------------------------

interface MockQueryResult {
  rows: Record<string, unknown>[];
  fields: { name: string }[];
}

/**
 * Build a minimal pg Pool mock. Each call to pool.connect() returns a fresh
 * client mock that executes the provided handler.
 */
function makePool(
  handler: (sql: string) => MockQueryResult | Promise<MockQueryResult>,
): InstanceType<typeof pg.Pool> {
  const release = vi.fn();

  const client = {
    query: vi.fn(async (sql: string) => {
      // The first call is always SET LOCAL statement_timeout — return empty
      if (sql.startsWith("SET LOCAL")) return { rows: [], fields: [] };
      return handler(sql);
    }),
    release,
  };

  return {
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as InstanceType<typeof pg.Pool>;
}

/** Pool whose client throws on the data query (not on SET LOCAL). */
function makeErrorPool(message: string): InstanceType<typeof pg.Pool> {
  let callCount = 0;
  const release = vi.fn();
  const client = {
    query: vi.fn(() => {
      callCount++;
      if (callCount === 1) return Promise.resolve({ rows: [], fields: [] }); // SET LOCAL
      return Promise.reject(new Error(message));
    }),
    release,
  };
  return {
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as InstanceType<typeof pg.Pool>;
}

// ---------------------------------------------------------------------------
// Unit tests (mock pool — no Docker required)
// ---------------------------------------------------------------------------

describe("createExecutor()", () => {
  it("returns rows and fields from a successful query", async () => {
    const pool = makePool(() => ({
      rows: [{ id: 1, name: "Alice" }],
      fields: [{ name: "id" }, { name: "name" }],
    }));
    const executor = createExecutor({ pool });
    const result = await executor.execute("SELECT id, name FROM public.users");
    expect(result.rows).toEqual([{ id: 1, name: "Alice" }]);
    expect(result.fields).toEqual(["id", "name"]);
    expect(result.rowCount).toBe(1);
  });

  it("appends LIMIT when the query has no LIMIT clause", async () => {
    let capturedSql = "";
    const pool = makePool((sql) => {
      capturedSql = sql;
      return { rows: [], fields: [] };
    });
    const executor = createExecutor({ pool, rowLimit: 100 });
    await executor.execute("SELECT * FROM public.estimates");
    expect(capturedSql).toContain("LIMIT 100");
  });

  it("does not append LIMIT when the query already has one", async () => {
    let capturedSql = "";
    const pool = makePool((sql) => {
      capturedSql = sql;
      return { rows: [], fields: [] };
    });
    const executor = createExecutor({ pool, rowLimit: 100 });
    await executor.execute("SELECT * FROM public.estimates LIMIT 10");
    expect(capturedSql).not.toMatch(/LIMIT 100/);
    expect(capturedSql).toContain("LIMIT 10");
  });

  it("sets truncated=true when result length equals rowLimit", async () => {
    const pool = makePool(() => ({
      rows: Array.from({ length: 50 }, (_, i) => ({ id: i })),
      fields: [{ name: "id" }],
    }));
    const executor = createExecutor({ pool, rowLimit: 50 });
    const result = await executor.execute("SELECT id FROM public.foo");
    expect(result.truncated).toBe(true);
  });

  it("sets truncated=false when result is shorter than rowLimit", async () => {
    const pool = makePool(() => ({
      rows: [{ id: 1 }, { id: 2 }],
      fields: [{ name: "id" }],
    }));
    const executor = createExecutor({ pool, rowLimit: 500 });
    const result = await executor.execute("SELECT id FROM public.foo");
    expect(result.truncated).toBe(false);
  });

  it("sets truncated=false when query has an explicit LIMIT", async () => {
    const pool = makePool(() => ({
      // Exactly 5 rows — matches the LIMIT 5 the user specified
      rows: Array.from({ length: 5 }, (_, i) => ({ id: i })),
      fields: [{ name: "id" }],
    }));
    const executor = createExecutor({ pool, rowLimit: 500 });
    const result = await executor.execute("SELECT id FROM public.foo LIMIT 5");
    // truncated=false because the user set their own LIMIT
    expect(result.truncated).toBe(false);
  });

  it("issues SET LOCAL statement_timeout before the query", async () => {
    const queries: string[] = [];
    const release = vi.fn();
    const client = {
      query: vi.fn((sql: string) => {
        queries.push(sql);
        return Promise.resolve({ rows: [], fields: [] });
      }),
      release,
    };
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as InstanceType<typeof pg.Pool>;

    const executor = createExecutor({ pool, statementTimeout: 5_000 });
    await executor.execute("SELECT 1");
    expect(queries[0]).toBe("SET LOCAL statement_timeout = 5000");
  });

  it("releases the client even when the query throws", async () => {
    const release = vi.fn();
    let callCount = 0;
    const client = {
      query: vi.fn(() => {
        callCount++;
        if (callCount === 1) return Promise.resolve({ rows: [], fields: [] }); // SET LOCAL
        return Promise.reject(new Error("query failed"));
      }),
      release,
    };
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as InstanceType<typeof pg.Pool>;

    const executor = createExecutor({ pool });
    await expect(executor.execute("SELECT 1")).rejects.toThrow("query failed");
    expect(release).toHaveBeenCalledOnce();
  });

  it("propagates query errors to the caller", async () => {
    const pool = makeErrorPool("relation does not exist");
    const executor = createExecutor({ pool });
    await expect(executor.execute("SELECT * FROM nonexistent")).rejects.toThrow(
      "relation does not exist",
    );
  });

  it("returns an empty rows array and rowCount=0 for a no-result query", async () => {
    const pool = makePool(() => ({ rows: [], fields: [{ name: "id" }] }));
    const executor = createExecutor({ pool });
    const result = await executor.execute("SELECT id FROM public.foo WHERE false");
    expect(result.rows).toEqual([]);
    expect(result.rowCount).toBe(0);
    expect(result.truncated).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Integration tests (real Postgres via Docker — gated on DATABASE_URL)
// ---------------------------------------------------------------------------

const DB_URL = process.env["DATABASE_URL"];

describe.skipIf(!DB_URL)("createExecutor() — integration (real Postgres)", () => {
  let pool: InstanceType<typeof pg.Pool>;

  beforeEach(async () => {
    const { default: pg } = await import("pg");
    pool = new pg.Pool({
      connectionString: DB_URL!.replace("pgsage:pgsage", "pgsage_readonly:pgsage_readonly"),
    });
  });

  afterEach(async () => {
    await pool.end();
  });

  it("executes a simple Chinook SELECT", async () => {
    const executor = createExecutor({ pool, rowLimit: 10 });
    const result = await executor.execute("SELECT artist_id, name FROM chinook.artist");
    expect(result.rowCount).toBeGreaterThan(0);
    expect(result.rowCount).toBeLessThanOrEqual(10);
    expect(result.fields).toContain("artist_id");
    expect(result.fields).toContain("name");
  });

  it("enforces rowLimit and marks truncated=true when result is at cap", async () => {
    const executor = createExecutor({ pool, rowLimit: 3 });
    const result = await executor.execute("SELECT artist_id FROM chinook.artist");
    expect(result.rowCount).toBe(3);
    expect(result.truncated).toBe(true);
  });

  it("respects an existing LIMIT in the query and does not double-limit", async () => {
    const executor = createExecutor({ pool, rowLimit: 100 });
    const result = await executor.execute(
      "SELECT artist_id, name FROM chinook.artist ORDER BY artist_id LIMIT 2",
    );
    expect(result.rowCount).toBe(2);
    expect(result.truncated).toBe(false);
  });

  it("rejects a write query from the read-only role", async () => {
    const executor = createExecutor({ pool });
    await expect(
      executor.execute("SELECT 1"), // harmless — just confirm the pool works
    ).resolves.toBeDefined();

    // The read-only role cannot INSERT — pg will throw a permission error
    // Note: the executor does NOT validate SQL; the validator must run first.
    // We test here that the DB role is the second line of defense.
    await expect(
      pool.query("INSERT INTO chinook.artist (name) VALUES ('test')"),
    ).rejects.toThrow(/permission denied/i);
  });
});
