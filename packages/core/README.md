# @pgsage/core

The pgsage SDK. All pipeline stages from schema retrieval to natural-language explanation, plus the `createAgent()` entrypoint that wires them together.

---

## Installation

```sh
pnpm add @pgsage/core
```

Requires `ANTHROPIC_API_KEY` and `VOYAGE_API_KEY` in the environment.

---

## Quick Example

```ts
import {
  createAgent,
  createPool,
  createReadonlyPool,
  VoyageEmbeddingProvider,
} from "@pgsage/core";

const agent = createAgent({
  pool: createPool(process.env.DATABASE_URL!),
  readonlyPool: createReadonlyPool(process.env.DATABASE_READONLY_URL!),
  embedder: new VoyageEmbeddingProvider({ apiKey: process.env.VOYAGE_API_KEY! }),
});

const response = await agent.query("Top 5 counties by median household income", {
  onProgress: (step, label) => console.log(`[${step}] ${label}`),
});

console.log(response.answer);      // "The highest median household income is..."
console.log(response.sql);         // the generated SELECT query
console.log(response.rows);        // result rows
console.log(response.displayHint); // suggested visualization layout
console.log(response.assumptions); // interpretive assumptions
```

---

## Pipeline Stages

| Module | Exported via | Description |
|--------|-------------|-------------|
| `retriever` | `@pgsage/core` | pgvector similarity search over schema embeddings |
| `planner` | `@pgsage/core` | Claude LLM → SQL + assumptions + `displayHint` |
| `validator` | `@pgsage/core` | AST safety check — rejects writes, DDL, multi-statement |
| `estimator` | `@pgsage/core` | `EXPLAIN FORMAT JSON` cost check before execution |
| `executor` | `@pgsage/core` | Read-only pool execution with row limit and statement timeout |
| `corrector` | `@pgsage/core` | Retry loop — re-plans with error context on failure |
| `explainer` | `@pgsage/core` | Claude LLM → concise natural-language answer from result rows |
| `orchestrator` | `@pgsage/core` | `createAgent()` — wires all stages into a single `query()` call |

Each module is also accessible as a namespace export:

```ts
import { validator, estimator, executor } from "@pgsage/core";

const { valid, reason } = validator.validate(sql);
const { exceedsThreshold, estimatedCost } = await estimator.createEstimator({ pool }).estimate(sql);
const { rows, fields, truncated } = await executor.createExecutor({ pool }).execute(sql);
```

---

## Configuration

`createAgent(config: OrchestratorConfig)` accepts:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `pool` | `pg.Pool` | required | Read-write pool (retrieval, EXPLAIN) |
| `readonlyPool` | `pg.Pool` | required | Read-only pool (query execution) |
| `embedder` | `EmbeddingProvider` | required | Embedding provider for pgvector search |
| `model` | `string` | `"anthropic/claude-sonnet-4-6"` | Mastra model string for the planner |
| `explainerModel` | `string` | same as `model` | Model for the explainer stage |
| `topK` | `number` | `10` | Schema chunks to retrieve |
| `costThreshold` | `number` | `1_000_000` | Max EXPLAIN cost before rejection |
| `rowThreshold` | `number` | `500_000` | Max EXPLAIN rows before rejection |
| `rowLimit` | `number` | `500` | Max rows returned by the executor |
| `statementTimeout` | `number` | `30_000` | Statement timeout in ms |
| `maxRetries` | `number` | `3` | Max self-correction retries |

---

## Key Types

```ts
// The response from agent.query()
interface QueryResponse {
  answer: string;                          // LLM-generated natural-language answer
  sql: string;                             // The executed SELECT query
  assumptions: string[];                   // Planner's interpretive assumptions
  displayHint: DisplayHint;               // "big" | "statrow" | "bar" | "grouped" | "table"
  rows: Record<string, unknown>[];         // Result rows
  rowCount: number;
  fields: string[];                        // Column names
  truncated: boolean;                      // True if rowLimit was hit
  attempts: { sql: string; error: string }[]; // Self-correction history
}

// Per-request options for query()
interface QueryOptions {
  onProgress?: (step: number, label: string) => void;
  // Steps: 0=Searching schema, 1=Generating SQL, 2=Validating & executing,
  //        3=Correcting query (retry only), 4=Summarizing results
}

// Suggested visualization layout
type DisplayHint = "big" | "statrow" | "bar" | "grouped" | "table";
```

---

## Testing

```sh
pnpm --filter @pgsage/core test
```

204 unit tests, 11 integration tests (require Docker + API keys, skipped by default).
