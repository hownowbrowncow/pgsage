# @pgsage/loaders

Data ingestion pipelines for pgsage. Currently ships the Census ACS 5-year estimates loader.

---

## Running

```sh
# Full load — all 50 states + DC + PR (~3–5 minutes)
pnpm --filter @pgsage/loaders load:census

# Smoke test — Rhode Island only (~10 seconds)
pnpm --filter @pgsage/loaders load:census:smoke
```

Requires `DATABASE_URL`, `VOYAGE_API_KEY`, and optionally `CENSUS_API_KEY` in `.env`.

---

## What Gets Loaded

The Census ACS loader fetches from the [Census Bureau API](https://api.census.gov/data.html) and populates three tables:

| Table | Rows | Description |
|-------|------|-------------|
| `public.geography` | 3,274 | States + counties with FIPS geo IDs |
| `public.variables` | 247 | ACS variable codes, labels, and categories |
| `public.estimates` | ~808,678 | Estimate values + margins of error |

After loading, the schema is indexed into `public.schema_embeddings` using Voyage AI `voyage-4-lite` embeddings (1024 dimensions) for pgvector similarity search.

### Variable categories

| Category | Examples |
|----------|---------|
| `income` | Median household income, per-capita income, Gini index |
| `poverty` | Population below poverty line, poverty ratios |
| `housing` | Home values, gross rent, occupancy, homeownership |
| `employment` | Labor force participation, unemployment, industry |
| `demographics` | Total population, age, sex, race, Hispanic origin |
| `education` | High school, bachelor's, graduate degree attainment |
| `transportation` | Commute mode, work from home, travel time |
| `health_insurance` | Coverage by age and sex |

---

## Schema Indexing

After data load, `indexSchema()` from `@pgsage/core` generates natural-language descriptions of each table and column, embeds them with Voyage AI, and upserts into `schema_embeddings`. This enables the retriever to find relevant schema context via cosine similarity.

Only the three agent-queryable tables above are indexed (`tables` option). Anything else in `schema_embeddings`, such as housekeeping tables or test fixtures, is pruned in the same transaction (`prune` option).

Re-index at any time without re-downloading Census data:

```sh
pnpm --filter @pgsage/loaders index:census  # embeddings only, no CENSUS_API_KEY needed
```

---

## Adding New Datasets

Each loader follows the same pattern:

1. Fetch data from the source API
2. Upsert into `geography`, `variables`, and `estimates` tables
3. Call `indexSchema()` with an explicit `tables` allowlist to update embeddings

Add a new entry point in `src/<dataset>/index.ts` and a corresponding script in `package.json`. The retriever and planner automatically pick up any new schema content on next query.

---

## Testing

```sh
pnpm --filter @pgsage/loaders test
```

51 unit tests covering API client, data transformation, and schema indexing logic.
