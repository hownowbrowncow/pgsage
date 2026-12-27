# pgsage

A schema-aware SQL agent that translates natural-language questions into safe, grounded PostgreSQL queries — with a web UI for exploring results visually or a CLI for piping into scripts.

Ask questions in plain English. pgsage introspects your schema, retrieves relevant context via pgvector similarity search, generates SQL with Claude, validates it against an AST safety checker, estimates the query cost before executing, self-corrects on failure, and explains the results in natural language.

---

## Features

- **Natural language to SQL** — Claude + Voyage AI embeddings for schema-aware query generation
- **LLM-generated answers** — dedicated explainer stage produces concise natural-language summaries from query results
- **Safe by default** — AST validator rejects non-SELECT statements, DDL, and dangerous functions; read-only execution pool; configurable row and cost limits
- **Self-correcting** — failed queries are retried with error context; corrector detects zero-row bugs and refines automatically
- **Assumption surfacing** — ambiguous terms produce explicit assumptions so you know what the agent interpreted
- **Web UI** — Next.js dashboard with SSE streaming, animated search, granular pipeline progress, and data visualizations (BigNumber, StatRow, BarChart, GroupedBarChart)
- **Composable SDK** — use the full pipeline or individual stages (`validate`, `createEstimator`, `createExecutor`, etc.)
- **Progress callbacks** — `onProgress` hook on `agent.query()` for real-time pipeline stage reporting

<!-- TODO: screenshot — hero shot of a BarChart result with prose answer and assumptions -->

---

## Architecture

```
Question
   │
   ▼
┌──────────┐    pgvector     ┌──────────────────┐
│ Retriever│◄───similarity───│ schema_embeddings │
└────┬─────┘                 └──────────────────┘
     │ schema context
     ▼
┌──────────┐    Claude       ┌──────────────────┐
│ Planner  │◄───Sonnet 4.6───│  few-shot prompt │
└────┬─────┘                 └──────────────────┘
     │ SQL + assumptions + displayHint
     ▼
┌──────────┐
│ Validator│  — AST parse; rejects non-SELECT / multi-statement / DDL
└────┬─────┘
     │
     ▼
┌──────────┐    EXPLAIN      ┌──────────────────┐
│ Estimator│◄───FORMAT JSON──│     Postgres     │
└────┬─────┘                 └──────────────────┘
     │ cost check
     ▼
┌──────────┐    read-only    ┌──────────────────┐
│ Executor │◄───pool─────────│     Postgres     │
└────┬─────┘                 └──────────────────┘
     │ rows
     ▼
┌──────────┐
│Corrector │  — retries planner with error context on failure
└────┬─────┘
     │
     ▼
┌──────────┐    Claude       ┌──────────────────┐
│ Explainer│◄───Sonnet 4.6───│  result rows     │
└────┬─────┘                 └──────────────────┘
     │ natural-language answer
     ▼
QueryResponse { answer, sql, rows, fields, assumptions, displayHint, attempts, … }
```

### Packages

| Package | Description |
|---------|-------------|
| `@pgsage/core` | SDK — all pipeline stages + `createAgent()` entrypoint |
| `@pgsage/cli` | Thin CLI wrapper (`pgsage query "..."`) |
| `@pgsage/web` | Next.js web UI with data visualizations and SSE streaming |
| `@pgsage/loaders` | Census ACS data ingestion pipeline |
| `@pgsage/eval` | 30-question evaluation harness |

---

## Quickstart

### Prerequisites

- Node.js ≥ 22
- Docker (for the bundled Postgres + pgvector instance)
- API keys: [Anthropic](https://console.anthropic.com), [Voyage AI](https://www.voyageai.com)
- Optional: [Census API key](https://api.census.gov/data/key_signup.html) (for the bundled Census ACS dataset)

### 1. Clone and install

```sh
git clone https://github.com/hownowbrowncow/pgsage.git
cd pgsage
pnpm install
```

### 2. Configure environment

```sh
cp .env.example .env
# Edit .env and add your API keys
```

```sh
# .env
DATABASE_URL=postgres://pgsage:pgsage@localhost:5433/pgsage
DATABASE_READONLY_URL=postgres://pgsage_readonly:pgsage_readonly@localhost:5433/pgsage
ANTHROPIC_API_KEY=sk-ant-...
VOYAGE_API_KEY=pa-...
CENSUS_API_KEY=...        # only needed for loading Census data
```

### 3. Start Postgres and run migrations

```sh
pnpm db:up
pnpm migrate up
```

### 4. Load Census ACS data

```sh
# Quick smoke test (Rhode Island only, ~10 seconds):
pnpm --filter @pgsage/loaders load:census:smoke

# Full load (all 50 states + DC + PR, ~3–5 minutes):
pnpm --filter @pgsage/loaders load:census
```

This loads 247 ACS variables × 3,274 geographies = ~808K estimates into Postgres and indexes the schema with Voyage AI embeddings.

### 5. Build

```sh
pnpm build
```

### 6. Query via CLI

```sh
# Default: coloured table output
node --env-file=.env node_modules/.bin/pgsage query \
  "What is the median household income in Providence County, Rhode Island?"

# Or link the binary globally:
pnpm --filter @pgsage/cli link --global
pgsage query "Top 10 counties by total population"
```

### 7. Start the web UI

```sh
pnpm dev:web
# Open http://localhost:3000
```

---

## CLI Usage

```
pgsage query <question> [options]

Options:
  --json          Output the full response as JSON
  --sql           Output only the generated SQL
  --raw           Output result rows as a JSON array
  --model <m>     Planner model (default: anthropic/claude-sonnet-4-6)
  --top-k <n>     Schema chunks to retrieve (default: 10)
  --row-limit <n> Maximum rows to return (default: 500)
  -v, --version   Show version
  -h, --help      Show help
```

### Examples

```sh
# Simple lookup
pgsage query "What is the median household income in Providence County, RI?"

# Ranking
pgsage query "Top 10 counties by total population"

# Cross-category join
pgsage query "Counties with median income above $100k and homeownership below 60%"

# Ambiguous question (surfaces assumptions)
pgsage query "Where do rich people live?"

# Pipe SQL to psql
pgsage query "Top 5 states by Gini index" --sql | psql $DATABASE_URL

# Parse results with jq
pgsage query "Median rent in California counties" --raw | jq '.[0]'
```

---

## SDK Usage

### Basic

```ts
import {
  createAgent,
  createPool,
  createReadonlyPool,
  VoyageEmbeddingProvider,
} from "@pgsage/core";

const pool = createPool(process.env.DATABASE_URL!);
const readonlyPool = createReadonlyPool(process.env.DATABASE_READONLY_URL!);
const embedder = new VoyageEmbeddingProvider({ apiKey: process.env.VOYAGE_API_KEY! });

const agent = createAgent({ pool, readonlyPool, embedder });

const response = await agent.query(
  "Which counties have a median household income above $100,000?",
);

console.log(response.answer);       // natural-language explanation
console.log(response.sql);          // the generated SQL
console.log(response.rows);         // result rows
console.log(response.fields);       // column names
console.log(response.displayHint);  // suggested viz: "big" | "bar" | "statrow" | "grouped" | "table"
console.log(response.assumptions);  // what the planner assumed
console.log(response.attempts);     // any self-correction attempts
```

### With progress reporting

```ts
const response = await agent.query(
  "Which counties have a median household income above $100,000?",
  {
    onProgress: (step, label) => {
      console.log(`[${step}] ${label}`);
      // [0] Searching schema…
      // [1] Generating SQL…
      // [2] Validating & executing…
      // [4] Summarizing results…
    },
  },
);
```

### Composable stages

Each pipeline stage is exported individually for fine-grained control:

```ts
import { validator, estimator, executor } from "@pgsage/core";

// Validate SQL safety (AST parse, no writes/DDL)
const result = validator.validate("SELECT 1");

// Estimate cost before executing
const est = estimator.createEstimator({ pool });
const { exceedsThreshold, estimatedCost } = await est.estimate(sql);

// Execute on a read-only pool with row limit
const exec = executor.createExecutor({ pool: readonlyPool, rowLimit: 100 });
const { rows, fields, truncated } = await exec.execute(sql);
```

---

## Evaluation

The `@pgsage/eval` package contains a 30-question benchmark against the Census ACS schema.

```sh
pnpm eval
```

**Baseline results (post-tuning, `anthropic/claude-sonnet-4-6`):**

| Metric | Score |
|--------|-------|
| Execution success | 100% (30/30) |
| Result correctness | 93.3% (28/30) |
| Assumption accuracy | 100% (6/6 ambiguous) |
| Self-correction recovery | 100% |
| Avg query duration | ~6.4s |

Questions cover simple lookups, ranking, cross-category joins, and ambiguous phrasing across all 8 Census variable categories (income, poverty, housing, employment, demographics, education, transportation, health_insurance).

---

## Development

```sh
pnpm build          # build all packages
pnpm test           # run all unit tests
pnpm lint           # ESLint (flat config, type-aware)
pnpm typecheck      # tsc --noEmit across all packages
pnpm eval           # run the 30-question eval benchmark

pnpm dev:web        # start the Next.js web UI (http://localhost:3000)
pnpm build:web      # production build of the web UI

pnpm db:up          # start Postgres in Docker
pnpm db:down        # stop (preserves data)
pnpm db:backup      # pg_dump → backups/pgsage-<timestamp>.sql.gz
pnpm db:restore     # restore latest backup
```

### Tech stack

- **Runtime**: Node.js 22, TypeScript 6, ESM throughout
- **Monorepo**: Turborepo + pnpm workspaces
- **Database**: PostgreSQL 16 + pgvector 0.8
- **LLM**: Claude Sonnet 4.6 via Mastra
- **Embeddings**: Voyage AI `voyage-4-lite` (1024 dimensions)
- **Web**: Next.js 15 App Router, React 19, Mantine v7, SSE streaming
- **Testing**: Vitest 4
- **Linting**: ESLint flat config + typescript-eslint

---

## Project layout

```
pgsage/
├── packages/
│   ├── core/          @pgsage/core    — SDK (all pipeline stages)
│   ├── cli/           @pgsage/cli     — CLI wrapper
│   ├── web/           @pgsage/web     — Next.js web UI
│   ├── loaders/       @pgsage/loaders — Census ACS data pipeline
│   └── eval/          @pgsage/eval    — evaluation harness
├── migrations/        node-pg-migrate SQL migrations
├── docker/            Docker Compose + Postgres init scripts
├── docs/              technical brief for the next release
├── design/            UI design comps
└── backups/           pg_dump backups (gitignored)
```

---

## License

MIT
