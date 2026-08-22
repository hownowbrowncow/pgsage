# pgsage — v1 Technical Brief

Schema-aware SQL agent. v1 scope: Census ACS data, SDK-first, Postgres-native (pgvector), local-first development.

---

## 1. Scope Decisions (locked)

| Decision               | Choice                                                                       |
| ---------------------- | ---------------------------------------------------------------------------- |
| v1 dataset             | Census ACS only (FEC deferred to v1.1)                                       |
| ACS variable coverage  | Curated slice, ~50–100 variables (income, housing, employment, demographics) |
| Geographic granularity | State + County (no tract-level in v1)                                        |
| Vector store           | pgvector (Postgres-native, no external infra)                                |
| Build priority         | SDK first; CLI is a thin wrapper over the SDK                                |
| LLM                    | Claude API (consistent with LeadForge/Mastra)                                |
| Orchestration          | Mastra                                                                       |

---

## 2. Tech Stack

- **Language:** TypeScript (strict mode), Node 20+
- **Database:** Postgres 16 + `pgvector` extension
- **Orchestration:** Mastra
- **LLM:** Claude API (Sonnet-class model for planning/correction; consider Haiku-class for cheap retrieval-adjacent calls if needed)
- **SQL parsing/validation:** `pgsql-ast-parser` (or `libpg-query` bindings if AST coverage proves insufficient)
- **DB client:** `pg` (node-postgres) with a dedicated read-only pooled connection
- **Package structure:** npm workspace monorepo
  - `packages/core` — the SDK (introspector, retriever, planner, validator, estimator, executor, corrector, orchestrator)
  - `packages/cli` — thin CLI wrapper (`npx pgsage query "..."`)
  - `packages/loaders` — Census ACS ingestion scripts (kept separate from core so the SDK stays dataset-agnostic)
- **Local dev:** Docker Compose (Postgres + pgvector image, e.g. `pgvector/pgvector:pg16`)
- **Testing:** Vitest for unit tests; a small fixture DB (Chinook, loaded via Compose) for fast validator/executor tests without touching Census data
- **Eval harness:** standalone script in `packages/loaders` or `packages/eval`, outputs JSON scoreboard

---

## 3. Architecture (v1)

```
NL Question
   │
   ▼
[1] Schema Retriever   ── pgvector similarity search over embedded
   │                       table/column/variable descriptions
   ▼
[2] Planner            ── Claude API: retrieved schema + few-shot
   │                       examples → SQL + stated assumptions
   ▼
[3] Validator           ── AST check: read-only, no unsafe patterns
   │
   ▼
[4] Cost Estimator      ── EXPLAIN (FORMAT JSON) → reject/flag
   │
   ▼
[5] Executor            ── read-only role, pooled connection, timeout
   │
   ▼
[6] Self-Correction     ── on error/zero-row surprise, re-plan (max 3 retries)
   │
   ▼
[7] Explainer           ── NL answer + SQL shown + assumptions surfaced
```

SDK exposes each stage as a composable function plus a single `agent.query(question: string)` entrypoint. CLI just calls the SDK and pretty-prints.

---

## 4. Census ACS Data Plan

### 4.1 Source

- Census Bureau ACS 5-Year API (most recent available vintage) — no bulk file wrangling needed for v1; pull via API into Postgres directly. Avoids FTP/bulk file parsing complexity for a first cut.
- Docs: `https://www.census.gov/data/developers/data-sets/acs-5year.html`

### 4.2 Schema (v1)

```sql
-- Geography dimension
geography (
  geo_id        text primary key,   -- FIPS-based composite id
  state_fips    text not null,
  county_fips   text,
  state_name    text not null,
  county_name   text,
  level         text not null       -- 'state' | 'county'
)

-- Variable crosswalk (this is the schema-ambiguity stress test)
variables (
  variable_code text primary key,   -- e.g. 'B19013_001E'
  label         text not null,      -- e.g. 'Median household income'
  concept       text,               -- e.g. 'Median Household Income in the Past 12 Months'
  category      text                -- our own bucketing: income | housing | employment | demographics
)

-- Long-format estimates
estimates (
  geo_id        text references geography(geo_id),
  variable_code text references variables(variable_code),
  estimate      numeric,
  margin_error  numeric,
  primary key (geo_id, variable_code)
)

-- Embeddings for retrieval (pgvector)
schema_embeddings (
  id            uuid primary key default gen_random_uuid(),
  object_type   text not null,      -- 'table' | 'variable' | 'column'
  object_ref    text not null,      -- variable_code or table name
  content       text not null,      -- text that was embedded
  embedding     vector(1536)
)
```

### 4.3 Curated Variable Set (~50–100)

Pull from these ACS categories to start (final list finalized during build, but scoping now to keep loader simple):

- **Income:** median household income, per-capita income, poverty rate, income distribution brackets
- **Housing:** median home value, median gross rent, owner vs. renter occupied %, housing units total
- **Employment:** labor force participation rate, unemployment rate, occupation categories (broad)
- **Demographics:** total population, median age, race/ethnicity breakdowns, educational attainment (broad buckets)

Each variable gets a `category` tag at load time to make retrieval + eval question design easier.

### 4.4 Loader

`packages/loaders/census/` — script that:

1. Fetches state + county geography list
2. Fetches the curated variable list for each geography
3. Upserts into `geography`, `variables`, `estimates`
4. Generates embeddings for `variables.label` + `concept` (and table-level descriptions) into `schema_embeddings`

Runs via `npm run load:census` — idempotent, safe to re-run.

---

## 5. Local Setup (target v1 dev experience)

```bash
git clone <repo>
cd pgsage
cp .env.example .env        # ANTHROPIC_API_KEY, CENSUS_API_KEY, DATABASE_URL
docker compose up -d        # Postgres + pgvector
npm install
npm run migrate             # create schema
npm run load:census         # populate geography/variables/estimates + embeddings
npm run build
npx pgsage query "What's the median household income in counties with population over 100,000?"
```

`docker-compose.yml` ships a single Postgres+pgvector service with a named volume, plus a read-only role created in the init SQL (`CREATE ROLE pgsage_readonly ...`) so the executor's safety story is real from the start, not bolted on later.

---

## 6. Guardrails (v1)

- Executor connects as `pgsage_readonly` — no write/DDL grants at the DB level (defense in depth beneath the AST validator)
- AST validator rejects any non-`SELECT` statement, multi-statement payloads, and known-dangerous functions
- Row limit cap (default 500) injected if the generated query lacks one
- `EXPLAIN` cost check before execution; configurable threshold, rejects/flags plans estimating over N rows scanned
- Assumptions surfaced pre-execution: e.g. "interpreting 'large counties' as population > 100,000" shown to the user before the query runs

---

## 7. Evaluation Harness (v1)

- ~30 hand-labeled NL questions against the Census schema, covering:
  - Simple lookups ("median income in Providence County, RI")
  - Comparative/ranking ("top 10 counties by unemployment rate")
  - Cross-category joins ("counties with high income but low homeownership rate")
  - Ambiguous phrasing tests (to validate the assumption-surfacing behavior)
- Metrics: execution success rate, result correctness, assumption accuracy, cost-guardrail trigger correctness, self-correction recovery rate
- Output: JSON scoreboard, simple markdown/HTML report generator for the README

---

## 8. Phased Development Plan

**Phase 0 — Scaffolding (few days)**

- Monorepo setup, Docker Compose (Postgres+pgvector), migrations, CI skeleton
- Fixture DB (Chinook) loaded for fast unit testing independent of Census data

**Phase 1 — Introspection + Retrieval**

- Schema introspector (works generically against any Postgres DB, tested against Chinook first)
- pgvector-backed retriever, embedding generation pipeline
- Unit tests: does retrieval surface the right tables/variables for known questions?

**Phase 2 — Planner**

- Claude API integration via Mastra
- Prompt design: retrieved schema + few-shot examples → SQL + assumptions
- Manual testing against Chinook before touching Census

**Phase 3 — Validator + Cost Estimator + Executor**

- AST validation, safety test suite (attempt injection/write patterns, confirm rejection)
- `EXPLAIN`-based cost estimation
- Read-only executor with timeout handling

**Phase 4 — Self-Correction Loop**

- Error-driven re-planning, capped retries
- Zero-row-result heuristic (is this a legitimately empty result or a likely query bug?)

**Phase 5 — Census Data Integration**

- Build and run the Census loader (Section 4.4)
- Point the full pipeline at the real Census schema for the first time
- Expect retrieval/prompt tuning iterations here — this is where the "real data is messier" lessons show up

**Phase 6 — Evaluation**

- Build the ~30-question eval set
- Run full benchmark, tune based on failure patterns
- Publish scoreboard in README

**Phase 7 — SDK Polish + CLI**

- Finalize SDK's public API surface (`agent.query()`, composable stage functions)
- Build CLI as a thin wrapper
- Write README, architecture diagram, quickstart, demo GIF

**Phase 8 — Publish**

- npm publish (`@yourname/pgsage` or unscoped if available)
- Launch write-up

---

## 9. Deferred to v1.1

- FEC campaign finance dataset (single state + single cycle, per earlier scoping discussion)
- Full ACS variable catalog beyond the curated slice
- Census tract-level geography
- Non-Postgres target support (MySQL/SQLite)
