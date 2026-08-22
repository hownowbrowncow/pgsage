import { describe, it, expect, vi } from "vitest";
import { upsertGeography, upsertVariables, upsertEstimates } from "./loader.js";
import type pg from "pg";
import type { GeoRecord, VariableDefinition, EstimateRecord } from "./types.js";

// ---------------------------------------------------------------------------
// Mock pool factory
// ---------------------------------------------------------------------------

interface MockPool {
  pool: InstanceType<typeof pg.Pool>;
  querySpy: ReturnType<typeof vi.fn>;
  connectSpy: ReturnType<typeof vi.fn>;
  clientQuerySpy: ReturnType<typeof vi.fn>;
  releaseSpy: ReturnType<typeof vi.fn>;
}

function makePool(): MockPool {
  const releaseSpy = vi.fn();
  const clientQuerySpy = vi.fn().mockResolvedValue({ rowCount: 0, rows: [] });
  const connectSpy = vi.fn().mockResolvedValue({ query: clientQuerySpy, release: releaseSpy });
  const querySpy = vi.fn().mockResolvedValue({ rowCount: 0, rows: [] });
  const pool = { query: querySpy, connect: connectSpy } as unknown as InstanceType<typeof pg.Pool>;
  return { pool, querySpy, connectSpy, clientQuerySpy, releaseSpy };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const stateRecord: GeoRecord = {
  geoId: "44",
  stateFips: "44",
  countyFips: null,
  stateName: "Rhode Island",
  countyName: null,
  level: "state",
};

const countyRecord: GeoRecord = {
  geoId: "44007",
  stateFips: "44",
  countyFips: "007",
  stateName: "Rhode Island",
  countyName: "Providence County",
  level: "county",
};

const varDef: VariableDefinition = {
  code: "B19013_001E",
  label: "Median household income",
  concept: "Median Household Income",
  category: "income",
  group: "B19013",
};

const estimateRecord: EstimateRecord = {
  geoId: "44",
  variableCode: "B19013_001E",
  estimate: 75000,
  marginError: 500,
};

// ---------------------------------------------------------------------------
// upsertGeography()
// ---------------------------------------------------------------------------

describe("upsertGeography()", () => {
  it("returns 0 for empty input without querying", async () => {
    const { pool, querySpy } = makePool();
    const count = await upsertGeography(pool, []);
    expect(count).toBe(0);
    expect(querySpy).not.toHaveBeenCalled();
  });

  it("returns the number of records upserted", async () => {
    const { pool } = makePool();
    const count = await upsertGeography(pool, [stateRecord, countyRecord]);
    expect(count).toBe(2);
  });

  it("issues a single INSERT ... ON CONFLICT query for a small batch", async () => {
    const { pool, querySpy } = makePool();
    await upsertGeography(pool, [stateRecord]);
    expect(querySpy).toHaveBeenCalledOnce();
    const sql = querySpy.mock.calls[0]?.[0] as string;
    expect(sql).toContain("INSERT INTO geography");
    expect(sql).toContain("ON CONFLICT (geo_id) DO UPDATE");
  });

  it("uses multiple batches when records exceed BATCH_SIZE", async () => {
    const { pool, querySpy } = makePool();
    const records: GeoRecord[] = Array.from({ length: 600 }, (_, i) => ({
      geoId: String(i).padStart(5, "0"),
      stateFips: "44",
      countyFips: String(i).padStart(3, "0"),
      stateName: "Rhode Island",
      countyName: `County ${i}`,
      level: "county" as const,
    }));
    const count = await upsertGeography(pool, records);
    expect(count).toBe(600);
    expect(querySpy).toHaveBeenCalledTimes(2);
  });

  it("passes null for optional county fields on state records", async () => {
    const { pool, querySpy } = makePool();
    await upsertGeography(pool, [stateRecord]);
    const params = querySpy.mock.calls[0]?.[1] as unknown[];
    expect(params).toContain(null);
  });
});

// ---------------------------------------------------------------------------
// upsertVariables()
// ---------------------------------------------------------------------------

describe("upsertVariables()", () => {
  it("returns 0 for empty input without querying", async () => {
    const { pool, querySpy } = makePool();
    const count = await upsertVariables(pool, []);
    expect(count).toBe(0);
    expect(querySpy).not.toHaveBeenCalled();
  });

  it("returns the number of definitions upserted", async () => {
    const { pool } = makePool();
    const count = await upsertVariables(pool, [varDef]);
    expect(count).toBe(1);
  });

  it("issues an INSERT ... ON CONFLICT query", async () => {
    const { pool, querySpy } = makePool();
    await upsertVariables(pool, [varDef]);
    const sql = querySpy.mock.calls[0]?.[0] as string;
    expect(sql).toContain("INSERT INTO variables");
    expect(sql).toContain("ON CONFLICT (variable_code) DO UPDATE");
  });

  it("includes code, label, concept, and category in the upsert params", async () => {
    const { pool, querySpy } = makePool();
    await upsertVariables(pool, [varDef]);
    const params = querySpy.mock.calls[0]?.[1] as unknown[];
    expect(params).toContain("B19013_001E");
    expect(params).toContain("Median household income");
    expect(params).toContain("income");
  });
});

// ---------------------------------------------------------------------------
// upsertEstimates()
// ---------------------------------------------------------------------------

describe("upsertEstimates()", () => {
  it("returns 0 for empty input without connecting", async () => {
    const { pool, connectSpy } = makePool();
    const count = await upsertEstimates(pool, []);
    expect(count).toBe(0);
    expect(connectSpy).not.toHaveBeenCalled();
  });

  it("returns the number of records upserted", async () => {
    const { pool } = makePool();
    const count = await upsertEstimates(pool, [estimateRecord]);
    expect(count).toBe(1);
  });

  it("wraps each batch in a transaction (BEGIN/COMMIT)", async () => {
    const { pool, clientQuerySpy } = makePool();
    await upsertEstimates(pool, [estimateRecord]);
    const calls = clientQuerySpy.mock.calls.map((c: unknown[]) => c[0] as string);
    expect(calls).toContain("BEGIN");
    expect(calls).toContain("COMMIT");
  });

  it("ROLLBACKs and rethrows on INSERT error", async () => {
    const releaseSpy = vi.fn();
    let callCount = 0;
    const failClientQuery = vi.fn(() => {
      callCount++;
      if (callCount === 1) return Promise.resolve({}); // BEGIN
      if (callCount === 2) return Promise.reject(new Error("insert failed"));
      return Promise.resolve({});
    });
    const failPool = {
      connect: vi.fn().mockResolvedValue({ query: failClientQuery, release: releaseSpy }),
    } as unknown as InstanceType<typeof pg.Pool>;

    await expect(upsertEstimates(failPool, [estimateRecord])).rejects.toThrow("insert failed");

    const calls = failClientQuery.mock.calls.map((c: unknown[]) => c[0] as string);
    expect(calls).toContain("ROLLBACK");
    expect(releaseSpy).toHaveBeenCalled();
  });

  it("batches into multiple transactions for large inputs", async () => {
    const { pool, connectSpy } = makePool();
    const records: EstimateRecord[] = Array.from({ length: 1100 }, (_, i) => ({
      geoId: String(i).padStart(5, "0"),
      variableCode: "B19013_001E",
      estimate: i * 100,
      marginError: 50,
    }));
    const count = await upsertEstimates(pool, records);
    expect(count).toBe(1100);
    // 1100 / 500 = 3 batches = 3 client connections
    expect(connectSpy).toHaveBeenCalledTimes(3);
  });
});
