/**
 * Integration tests for the census loader pipeline.
 *
 * These tests require real external services and are skipped unless all three
 * environment variables are present:
 *   - DATABASE_URL      — local Postgres (Docker)
 *   - CENSUS_API_KEY    — Census Bureau API key
 *   - VOYAGE_API_KEY    — Voyage AI API key
 *
 * Run the full pipeline in smoke mode to validate end-to-end connectivity
 * without a 3-5 minute full load.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";

const DB_URL = process.env["DATABASE_URL"];
const CENSUS_KEY = process.env["CENSUS_API_KEY"];
const VOYAGE_KEY = process.env["VOYAGE_API_KEY"];
const ALL_KEYS = !!(DB_URL && CENSUS_KEY && VOYAGE_KEY);

describe.skipIf(!ALL_KEYS)(
  "Census loader — integration (smoke mode, requires all API keys)",
  () => {
    let pool: pg.Pool;

    beforeAll(() => {
      pool = new pg.Pool({ connectionString: DB_URL! });
    });

    afterAll(async () => {
      await pool.end();
    });

    // timeout: 30s — Census API can be slow
    it("fetchStates returns at least 50 GeoRecords from the Census API", async () => {
        const { fetchStates } = await import("./api.js");
        const config = {
          apiKey: CENSUS_KEY!,
          vintage: 2024,
          baseUrl: "https://api.census.gov/data",
          databaseUrl: DB_URL!,
          voyageApiKey: VOYAGE_KEY!,
          batchDelayMs: 0,
          maxRetries: 3,
          requestTimeoutMs: 30_000,
        };
        const states = await fetchStates(config);
        expect(states.length).toBeGreaterThanOrEqual(50);
        // Spot-check Rhode Island
        const ri = states.find((s) => s.stateFips === "44");
        expect(ri).toBeDefined();
        expect(ri!.stateName).toContain("Rhode Island");
      expect(ri!.level).toBe("state");
    });

    // timeout: 2min — smoke pipeline makes several Census API calls
    it("smoke pipeline: loads RI geography + 8 variables into DB and verifies row counts", async () => {
        // Import everything locally to get fresh instances
        const { fetchStates, fetchCounties, fetchEstimates, SMOKE_STATE_FIPS } =
          await import("./api.js");
        const { upsertGeography, upsertVariables, upsertEstimates } =
          await import("./loader.js");
        const { SMOKE_TEST_VARIABLES } = await import("./variables.js");

        const config = {
          apiKey: CENSUS_KEY!,
          vintage: 2024,
          baseUrl: "https://api.census.gov/data",
          databaseUrl: DB_URL!,
          voyageApiKey: VOYAGE_KEY!,
          smoke: true,
          batchDelayMs: 100,
          maxRetries: 3,
          requestTimeoutMs: 30_000,
        };

        // Fetch & load RI state
        const allStates = await fetchStates(config);
        const riStates = allStates.filter((g) => g.stateFips === SMOKE_STATE_FIPS);
        const geoCount = await upsertGeography(pool, riStates);
        expect(geoCount).toBe(1);

        // Fetch & load RI counties
        const counties = await fetchCounties(config, SMOKE_STATE_FIPS);
        expect(counties.length).toBeGreaterThan(0);
        const countyCount = await upsertGeography(pool, counties);
        expect(countyCount).toBeGreaterThan(0);

        // Upsert smoke variables
        const varCount = await upsertVariables(pool, SMOKE_TEST_VARIABLES);
        expect(varCount).toBe(SMOKE_TEST_VARIABLES.length);

        // Fetch & load state estimates
        const stateEst = await fetchEstimates(config, "state", SMOKE_TEST_VARIABLES, SMOKE_STATE_FIPS);
        expect(stateEst.length).toBeGreaterThan(0);
        const estCount = await upsertEstimates(pool, stateEst);
        expect(estCount).toBeGreaterThan(0);

        // Verify rows exist in DB
        const geoRow = await pool.query<{ count: string }>(
          "SELECT count(*) FROM geography WHERE state_fips = $1",
          [SMOKE_STATE_FIPS],
        );
        expect(Number(geoRow.rows[0]?.count)).toBeGreaterThanOrEqual(1);

        const varRow = await pool.query<{ count: string }>(
          "SELECT count(*) FROM variables WHERE variable_code = ANY($1::text[])",
          [SMOKE_TEST_VARIABLES.map((v) => v.code)],
        );
        expect(Number(varRow.rows[0]?.count)).toBe(SMOKE_TEST_VARIABLES.length);

        const estRow = await pool.query<{ count: string }>(
          "SELECT count(*) FROM estimates WHERE geo_id = $1",
          [SMOKE_STATE_FIPS],
        );
        expect(Number(estRow.rows[0]?.count)).toBeGreaterThanOrEqual(1);
    });
  },
);
