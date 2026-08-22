import { describe, it, expect, vi, beforeEach } from "vitest";
import { createEstimator } from "./index.js";
import type pg from "pg";

// ---------------------------------------------------------------------------
// Helpers — mock pool factory
// ---------------------------------------------------------------------------

/**
 * Build a minimal pg Pool mock that returns a fixed EXPLAIN JSON response.
 * The "QUERY PLAN" column name matches what PostgreSQL actually returns.
 */
function makePool(planRows: number, planCost: number): InstanceType<typeof pg.Pool> {
  return {
    query: vi.fn().mockResolvedValue({
      rows: [
        {
          "QUERY PLAN": [
            {
              Plan: {
                "Node Type": "Seq Scan",
                "Total Cost": planCost,
                "Plan Rows": planRows,
              },
            },
          ],
        },
      ],
    }),
  } as unknown as InstanceType<typeof pg.Pool>;
}

/** Pool that rejects to simulate a DB error. */
function makeErrorPool(message: string): InstanceType<typeof pg.Pool> {
  return {
    query: vi.fn().mockRejectedValue(new Error(message)),
  } as unknown as InstanceType<typeof pg.Pool>;
}

/** Pool that returns an empty QUERY PLAN array. */
function makeEmptyPool(): InstanceType<typeof pg.Pool> {
  return {
    query: vi.fn().mockResolvedValue({ rows: [{ "QUERY PLAN": [] }] }),
  } as unknown as InstanceType<typeof pg.Pool>;
}

// ---------------------------------------------------------------------------
// Unit tests (mock pool — no Docker required)
// ---------------------------------------------------------------------------

describe("createEstimator()", () => {
  it("returns estimatedCost and estimatedRows from the EXPLAIN plan", async () => {
    const pool = makePool(275, 4.75);
    const estimator = createEstimator({ pool });
    const result = await estimator.estimate("SELECT * FROM chinook.artist");
    expect(result.estimatedCost).toBe(4.75);
    expect(result.estimatedRows).toBe(275);
  });

  it("does not exceed threshold for a cheap query", async () => {
    const pool = makePool(100, 50);
    const estimator = createEstimator({ pool, costThreshold: 10_000, rowThreshold: 10_000 });
    const result = await estimator.estimate("SELECT 1");
    expect(result.exceedsThreshold).toBe(false);
    expect(result.thresholdReason).toBeUndefined();
  });

  it("flags when estimatedCost exceeds costThreshold", async () => {
    const pool = makePool(100, 500_000);
    const estimator = createEstimator({ pool, costThreshold: 100_000 });
    const result = await estimator.estimate("SELECT * FROM big_table");
    expect(result.exceedsThreshold).toBe(true);
    expect(result.thresholdReason).toContain("cost threshold");
  });

  it("flags when estimatedRows exceeds rowThreshold", async () => {
    const pool = makePool(1_000_000, 50);
    const estimator = createEstimator({ pool, rowThreshold: 500_000 });
    const result = await estimator.estimate("SELECT * FROM huge_table");
    expect(result.exceedsThreshold).toBe(true);
    expect(result.thresholdReason).toContain("row threshold");
  });

  it("flags both thresholds when both are exceeded", async () => {
    const pool = makePool(1_000_000, 2_000_000);
    const estimator = createEstimator({ pool, costThreshold: 100_000, rowThreshold: 500_000 });
    const result = await estimator.estimate("SELECT * FROM enormous_table");
    expect(result.exceedsThreshold).toBe(true);
    expect(result.thresholdReason).toContain("cost threshold");
    expect(result.thresholdReason).toContain("row threshold");
  });

  it("uses default thresholds when none are configured", async () => {
    // Just below both defaults (1_000_000 cost, 500_000 rows)
    const pool = makePool(499_999, 999_999);
    const estimator = createEstimator({ pool });
    const result = await estimator.estimate("SELECT 1");
    expect(result.exceedsThreshold).toBe(false);
  });

  it("prepends EXPLAIN (FORMAT JSON) to the sql passed to the pool", async () => {
    const querySpy = vi.fn().mockResolvedValue({
      rows: [{ "QUERY PLAN": [{ Plan: { "Total Cost": 1, "Plan Rows": 10 } }] }],
    });
    const pool = { query: querySpy } as unknown as InstanceType<typeof pg.Pool>;
    const estimator = createEstimator({ pool });
    const sql = "SELECT id FROM public.estimates LIMIT 10";
    await estimator.estimate(sql);
    expect(querySpy).toHaveBeenCalledWith(`EXPLAIN (FORMAT JSON) ${sql}`);
  });

  it("throws when the pool rejects", async () => {
    const pool = makeErrorPool("connection refused");
    const estimator = createEstimator({ pool });
    await expect(estimator.estimate("SELECT 1")).rejects.toThrow("connection refused");
  });

  it("throws when EXPLAIN returns no plan rows", async () => {
    const pool = makeEmptyPool();
    const estimator = createEstimator({ pool });
    await expect(estimator.estimate("SELECT 1")).rejects.toThrow("no plan rows");
  });
});

// ---------------------------------------------------------------------------
// Integration tests (real Postgres via Docker — gated on DATABASE_URL)
// ---------------------------------------------------------------------------

const DB_URL = process.env["DATABASE_URL"];

describe.skipIf(!DB_URL)("createEstimator() — integration (real Postgres)", () => {
  let pool: InstanceType<typeof pg.Pool>;

  beforeEach(async () => {
    const { default: pg } = await import("pg");
    pool = new pg.Pool({ connectionString: DB_URL });
  });

  it("estimates a simple Chinook SELECT", async () => {
    const estimator = createEstimator({ pool });
    const result = await estimator.estimate("SELECT * FROM chinook.artist");
    expect(result.estimatedCost).toBeGreaterThan(0);
    expect(result.estimatedRows).toBeGreaterThan(0);
    expect(result.exceedsThreshold).toBe(false);
  });

  it("estimates a JOIN query", async () => {
    const estimator = createEstimator({ pool });
    const result = await estimator.estimate(
      `SELECT a.name, COUNT(t.track_id)
       FROM chinook.artist a
       JOIN chinook.album al ON a.artist_id = al.artist_id
       JOIN chinook.track t ON al.album_id = t.album_id
       GROUP BY a.name`,
    );
    expect(result.estimatedCost).toBeGreaterThan(0);
    expect(result.estimatedRows).toBeGreaterThan(0);
  });

  it("triggers the cost threshold for a configurable low ceiling", async () => {
    const estimator = createEstimator({ pool, costThreshold: 0.001 });
    const result = await estimator.estimate("SELECT * FROM chinook.artist");
    expect(result.exceedsThreshold).toBe(true);
    expect(result.thresholdReason).toContain("cost threshold");
  });
});
