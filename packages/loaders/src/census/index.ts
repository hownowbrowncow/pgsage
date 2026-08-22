/**
 * Census ACS Loader
 *
 * Fetches state + county geography and the curated ACS variable set from the
 * Census Bureau API, then upserts into `geography`, `variables`, `estimates`,
 * and generates embeddings into `schema_embeddings`.
 *
 * Run via: pnpm --filter @pgsage/loaders load:census
 *
 * Not yet implemented — Phase 5.
 */

function loadCensusData(): Promise<void> {
  throw new Error("Not implemented: census loader");
}

void loadCensusData().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
