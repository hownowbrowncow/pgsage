/**
 * Census DB loader — upserts GeoRecords, VariableDefinitions, and
 * EstimateRecords into the pgsage Postgres schema.
 *
 * All three functions are idempotent: safe to re-run with the same data.
 * Estimates are batched into chunks of ESTIMATE_BATCH_SIZE rows to avoid
 * OOM on large payloads (~680K rows total for the full dataset).
 */

import type pg from "pg";
import type { GeoRecord, VariableDefinition, EstimateRecord } from "./types.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ESTIMATE_BATCH_SIZE = 500;
const GEO_BATCH_SIZE = 500;

// ---------------------------------------------------------------------------
// Geography
// ---------------------------------------------------------------------------

/**
 * Upsert geography records into the `geography` table.
 * Uses INSERT ... ON CONFLICT (geo_id) DO UPDATE to handle re-runs.
 * Batches inserts to avoid exceeding PostgreSQL's parameter limit.
 *
 * @returns Total number of rows upserted.
 */
export async function upsertGeography(
  pool: InstanceType<typeof pg.Pool>,
  records: GeoRecord[],
): Promise<number> {
  if (records.length === 0) return 0;

  let total = 0;
  const batches = chunkArray(records, GEO_BATCH_SIZE);

  for (const batch of batches) {
    // Build multi-row VALUES clause
    const values: unknown[] = [];
    const placeholders = batch.map((rec, i) => {
      const base = i * 6;
      values.push(
        rec.geoId,
        rec.stateFips,
        rec.countyFips ?? null,
        rec.stateName,
        rec.countyName ?? null,
        rec.level,
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
    });

    await pool.query(
      `INSERT INTO geography (geo_id, state_fips, county_fips, state_name, county_name, level)
       VALUES ${placeholders.join(", ")}
       ON CONFLICT (geo_id) DO UPDATE SET
         state_fips  = EXCLUDED.state_fips,
         county_fips = EXCLUDED.county_fips,
         state_name  = EXCLUDED.state_name,
         county_name = EXCLUDED.county_name,
         level       = EXCLUDED.level`,
      values,
    );

    total += batch.length;
  }

  return total;
}

// ---------------------------------------------------------------------------
// Variables
// ---------------------------------------------------------------------------

/**
 * Upsert variable definitions into the `variables` table.
 * The full curated list is only ~247 rows so a single upsert suffices.
 *
 * @returns Total number of rows upserted.
 */
export async function upsertVariables(
  pool: InstanceType<typeof pg.Pool>,
  definitions: VariableDefinition[],
): Promise<number> {
  if (definitions.length === 0) return 0;

  const values: unknown[] = [];
  const placeholders = definitions.map((def, i) => {
    const base = i * 4;
    values.push(def.code, def.label, def.concept, def.category);
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`;
  });

  await pool.query(
    `INSERT INTO variables (variable_code, label, concept, category)
     VALUES ${placeholders.join(", ")}
     ON CONFLICT (variable_code) DO UPDATE SET
       label    = EXCLUDED.label,
       concept  = EXCLUDED.concept,
       category = EXCLUDED.category`,
    values,
  );

  return definitions.length;
}

// ---------------------------------------------------------------------------
// Estimates
// ---------------------------------------------------------------------------

/**
 * Upsert estimate records into the `estimates` table.
 * Batches rows to avoid OOM; each batch runs in a single transaction.
 *
 * @returns Total number of rows upserted.
 */
export async function upsertEstimates(
  pool: InstanceType<typeof pg.Pool>,
  records: EstimateRecord[],
): Promise<number> {
  if (records.length === 0) return 0;

  let total = 0;
  const batches = chunkArray(records, ESTIMATE_BATCH_SIZE);

  for (const batch of batches) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const values: unknown[] = [];
      const placeholders = batch.map((rec, i) => {
        const base = i * 4;
        values.push(rec.geoId, rec.variableCode, rec.estimate ?? null, rec.marginError ?? null);
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`;
      });

      await client.query(
        `INSERT INTO estimates (geo_id, variable_code, estimate, margin_error)
         VALUES ${placeholders.join(", ")}
         ON CONFLICT (geo_id, variable_code) DO UPDATE SET
           estimate     = EXCLUDED.estimate,
           margin_error = EXCLUDED.margin_error`,
        values,
      );

      await client.query("COMMIT");
      total += batch.length;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return total;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function chunkArray<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
}
