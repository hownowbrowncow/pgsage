/**
 * Census ACS Loader — CLI entrypoint
 *
 * Fetches 2024 ACS 5-Year data from the Census Bureau API and populates
 * the local pgsage Postgres database, then indexes the schema into
 * schema_embeddings via Voyage AI.
 *
 * Usage:
 *   pnpm --filter @pgsage/loaders load:census          # full run (~3-5 min)
 *   pnpm --filter @pgsage/loaders load:census:smoke    # smoke test (~10 sec)
 *   pnpm --filter @pgsage/loaders load:census -- --smoke
 *   pnpm --filter @pgsage/loaders index:census         # re-index embeddings only
 *
 * Required env vars: CENSUS_API_KEY (not needed with --index-only),
 * DATABASE_URL, VOYAGE_API_KEY
 */

import pg from "pg";
import { introspector, retriever, embeddings } from "@pgsage/core";

const { introspect } = introspector;
const { indexSchema } = retriever;
const { VoyageEmbeddingProvider } = embeddings;
import { fetchStates, fetchCounties, fetchEstimates, SMOKE_STATE_FIPS } from "./api.js";
import { upsertGeography, upsertVariables, upsertEstimates } from "./loader.js";
import { CENSUS_VARIABLES, SMOKE_TEST_VARIABLES } from "./variables.js";
import type { CensusConfig, LoadSummary } from "./types.js";

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const isSmoke = process.argv.includes("--smoke");
const isIndexOnly = process.argv.includes("--index-only");

/**
 * The tables the agent may query. Only these are embedded; anything else in
 * schema_embeddings (housekeeping tables, test fixtures) is pruned.
 */
const CENSUS_TABLES = ["public.geography", "public.variables", "public.estimates"];

async function indexCensusSchema(
  pool: pg.Pool,
  voyageApiKey: string,
): Promise<retriever.IndexSchemaResult> {
  const schema = await introspect(pool, { schemas: ["public"] });
  const embedder = new VoyageEmbeddingProvider({ apiKey: voyageApiKey });
  return indexSchema(pool, schema, embedder, { tables: CENSUS_TABLES, prune: true });
}

function logIndexResult(result: retriever.IndexSchemaResult): void {
  console.log(`  ✓ ${result.rowsUpserted} schema embedding rows upserted`);
  console.log(`  ✓ ${result.rowsDeleted} stale schema embedding rows pruned`);
  console.log(`  ✓ ${result.totalTokens} embedding tokens consumed`);
}

async function runIndexOnly(databaseUrl: string, voyageApiKey: string): Promise<void> {
  console.log("\npgsage Census schema re-index\n");
  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    logIndexResult(await indexCensusSchema(pool, voyageApiKey));
  } finally {
    await pool.end();
  }
}

async function run(): Promise<void> {
  const startMs = Date.now();

  // --- Validate environment -----------------------------------------------
  const apiKey = process.env["CENSUS_API_KEY"];
  const databaseUrl = process.env["DATABASE_URL"];
  const voyageApiKey = process.env["VOYAGE_API_KEY"];

  if (!databaseUrl) throw new Error("DATABASE_URL environment variable is required.");
  if (!voyageApiKey) throw new Error("VOYAGE_API_KEY environment variable is required.");

  if (isIndexOnly) {
    await runIndexOnly(databaseUrl, voyageApiKey);
    return;
  }

  if (!apiKey) throw new Error("CENSUS_API_KEY environment variable is required.");

  const config: CensusConfig = {
    apiKey,
    vintage: 2024,
    baseUrl: "https://api.census.gov/data",
    databaseUrl,
    voyageApiKey,
    smoke: isSmoke,
    batchDelayMs: 200,
    maxRetries: 3,
    requestTimeoutMs: 30_000,
  };

  const variables = isSmoke ? SMOKE_TEST_VARIABLES : CENSUS_VARIABLES;
  const mode = isSmoke ? "SMOKE TEST" : "FULL";

  console.log(`\npgsage Census ACS Loader — ${mode} mode`);
  console.log(`Vintage: ${config.vintage} ACS 5-Year`);
  console.log(`Variables: ${variables.length}`);
  if (isSmoke) {
    console.log(`Geography: Rhode Island only (state FIPS ${SMOKE_STATE_FIPS})`);
  }
  console.log("");

  // --- Database setup -------------------------------------------------------
  const pool = new pg.Pool({ connectionString: databaseUrl });

  const summary: LoadSummary = {
    geographiesUpserted: 0,
    variablesUpserted: 0,
    estimatesUpserted: 0,
    embeddingTokens: 0,
    elapsedMs: 0,
  };

  try {
    // --- 1. Geography -------------------------------------------------------
    console.log("Step 1/6: Fetching states...");
    const states = isSmoke
      ? (await fetchStates(config)).filter((g) => g.stateFips === SMOKE_STATE_FIPS)
      : await fetchStates(config);
    summary.geographiesUpserted += await upsertGeography(pool, states);
    console.log(`  ✓ ${states.length} states upserted`);

    console.log("Step 2/6: Fetching counties...");
    const counties = await fetchCounties(config, isSmoke ? SMOKE_STATE_FIPS : "*");
    summary.geographiesUpserted += await upsertGeography(pool, counties);
    console.log(`  ✓ ${counties.length} counties upserted`);

    // --- 2. Variables -------------------------------------------------------
    console.log("Step 3/6: Upserting variable definitions...");
    summary.variablesUpserted = await upsertVariables(pool, variables);
    console.log(`  ✓ ${summary.variablesUpserted} variables upserted`);

    // --- 3. Estimates — states ----------------------------------------------
    console.log("Step 4/6: Fetching state-level estimates...");
    const stateEstimates = await fetchEstimates(
      config,
      "state",
      variables,
      isSmoke ? SMOKE_STATE_FIPS : undefined,
    );
    summary.estimatesUpserted += await upsertEstimates(pool, stateEstimates);
    console.log(`  ✓ ${stateEstimates.length} state estimate rows upserted`);

    // --- 4. Estimates — counties --------------------------------------------
    console.log("Step 5/6: Fetching county-level estimates...");
    const countyEstimates = await fetchEstimates(
      config,
      "county",
      variables,
      isSmoke ? SMOKE_STATE_FIPS : undefined,
    );
    summary.estimatesUpserted += await upsertEstimates(pool, countyEstimates);
    console.log(`  ✓ ${countyEstimates.length} county estimate rows upserted`);

    // --- 5. Schema embedding -----------------------------------------------
    console.log("Step 6/6: Introspecting schema and indexing embeddings...");
    const indexResult = await indexCensusSchema(pool, voyageApiKey);
    summary.embeddingTokens = indexResult.totalTokens;
    logIndexResult(indexResult);

    // --- Summary ------------------------------------------------------------
    summary.elapsedMs = Date.now() - startMs;
    const elapsed = (summary.elapsedMs / 1000).toFixed(1);

    console.log(`\n${"─".repeat(50)}`);
    console.log(`Census load complete in ${elapsed}s`);
    console.log(`  Geographies : ${summary.geographiesUpserted}`);
    console.log(`  Variables   : ${summary.variablesUpserted}`);
    console.log(`  Estimates   : ${summary.estimatesUpserted}`);
    console.log(`  Emb. tokens : ${summary.embeddingTokens}`);
    console.log(`${"─".repeat(50)}\n`);
  } finally {
    await pool.end();
  }
}

void run().catch((error: unknown) => {
  console.error("\nCensus loader failed:");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
