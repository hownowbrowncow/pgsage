# Schema-Aware SQL Agent — Tech Brief

## 1. Overview

An open-source agent that answers natural-language questions against large, messy, real-world relational databases by dynamically grounding itself in schema — rather than stuffing a full schema into every prompt. Validated against two public government datasets (FEC campaign finance, Census ACS) chosen specifically because they're large, poorly-normalized in places, and full of ambiguous naming — the conditions that break naive text-to-SQL tools.

**Positioning:** not another text-to-SQL demo. The differentiator is production-grade guardrails (cost estimation, read-only enforcement, self-correction) and a schema-retrieval layer that scales to real enterprise schemas, not toy 5-table databases.

**Working name:** `pgsage` (placeholder — bikeshed later)

---

## 2. Goals

- Demonstrate multi-agent orchestration, retrieval design, and production AI-infra thinking (portfolio piece for AI systems engineering roles)
- Ship as both a CLI (`npx pgsage query "..."`) and an embeddable TS SDK
- Be genuinely useful enough to attract GitHub stars — real utility, not just a demo repo
- Prove the architecture generalizes across schema styles by validating on two structurally different public datasets

---

## 3. Architecture

```
NL Question
   │
   ▼
[1] Schema Retriever  ──► pulls relevant tables/columns via embedding search
   │                       over introspected schema metadata
   ▼
[2] Planner/Generator ──► LLM generates SQL + stated assumptions
   │
   ▼
[3] Validator         ──► AST-level check: read-only, no unsafe patterns,
   │                       blocks writes/DDL/pg_sleep/etc.
   ▼
[4] Cost Estimator    ──► EXPLAIN (FORMAT JSON) → reject/flag expensive plans
   │
   ▼
[5] Executor          ──► read-only pooled connection, timeout-bound
   │
   ▼
[6] Self-Correction   ──► on error or zero-row surprise, re-plan (capped retries)
   │
   ▼
[7] Explainer         ──► NL answer + SQL shown + assumptions surfaced
```

### Components (TypeScript)

| Module         | Responsibility                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------- |
| `introspector` | Crawls `information_schema` + FK graph into a structured schema object                          |
| `retriever`    | Embeds table/column descriptions (from comments or LLM-generated), semantic search per question |
| `planner`      | LLM call: retrieved schema + few-shot examples → SQL + rationale                                |
| `validator`    | SQL AST parsing (`pgsql-ast-parser` or similar) for safety enforcement                          |
| `estimator`    | Wraps `EXPLAIN`, applies cost thresholds                                                        |
| `executor`     | Read-only role, connection pooling, timeouts                                                    |
| `corrector`    | Error-driven re-planning loop, max N retries                                                    |
| `orchestrator` | Ties the above into a single agent loop (Mastra-based, consistent with LeadForge)               |

---

## 4. Datasets

### 4.1 FEC Campaign Finance Data

- **Source:** [FEC Bulk Data](https://www.fec.gov/data/browse-data/?tab=bulk-data) — free, no API key required for bulk files
- **Why it's a good stress test:** contribution routing is genuinely ambiguous (individual → committee → candidate, with multiple contribution _types_ depending on entity), naming conventions are legacy/non-obvious (`transaction_tp`, `entity_tp`), and temporal filing periods add a dimension most demos skip
- **Core tables to load:**
  - `candidates` (candidate master)
  - `committees` (committee master)
  - `individual_contributions` (itemized, largest table — millions of rows, good for cost-estimation testing)
  - `committee_contributions` (committee-to-committee transfers)
  - `disbursements`
  - `linkages` (candidate-committee linkage table)
- **Sample eval questions:**
  - "Which committees received the most individual contributions over $1,000 in the last cycle?"
  - "How much did candidate X's campaign spend vs. raise?"
  - "What's the average contribution size by state?"

### 4.2 Census Bureau ACS (American Community Survey)

- **Source:** [Census API](https://www.census.gov/data/developers/data-sets/acs-5year.html) or bulk downloads
- **Why it's a good stress test:** geographic hierarchy (state → county → tract → block group) forces the agent to reason about join paths that aren't obvious from column names alone; thousands of variable codes (`B19013_001E` = median household income) are a naming-ambiguity nightmare — good test of the retriever's ability to map natural language to cryptic variable codes
- **Core tables to load:**
  - `geography` (FIPS codes, hierarchy)
  - `variables` (variable code → human-readable label crosswalk — critical for retrieval)
  - `estimates` (the actual data, long-format: geography_id, variable_id, estimate, margin_of_error)
- **Sample eval questions:**
  - "What's the median household income in counties with population over 100,000?"
  - "Which states have the highest percentage of renters vs. homeowners?"
  - "Show unemployment rate by county in [state], sorted descending"

### 4.3 Why both

Two datasets with very different schema _shapes_ (FEC = normalized transactional; Census = long-format with a variable crosswalk) prove the retrieval layer generalizes rather than being tuned to one schema style. This is the README narrative: "toy schema → structurally distinct real government datasets."

---

## 5. Evaluation Harness

- Fixed set of ~30–50 NL questions per dataset, hand-labeled with expected SQL or expected result shape
- Metrics tracked per run:
  - **Execution success rate** (query runs without error)
  - **Result correctness** (matches expected output, allowing for equivalent query forms)
  - **Assumption accuracy** (did the agent correctly state its interpretation of ambiguous terms?)
  - **Cost-guardrail trigger rate** (did it correctly flag/reject expensive queries?)
  - **Self-correction recovery rate** (of queries that initially failed, what % succeeded after retry?)
- Store results as JSON, render a simple scoreboard (could reuse the "eval harness" idea from the broader project list as a shared component)

---

## 6. Guardrails (first-class, not bolted on)

- Enforced Postgres read-only role for the execution connection
- AST-level rejection of writes/DDL/`pg_sleep`/multi-statement injection
- Row limit cap on all generated queries unless explicitly overridden
- Query cost threshold via `EXPLAIN` before execution — reject table scans over a configurable row estimate
- All assumptions the agent makes about ambiguous terms are surfaced to the user _before_ execution, not just in the final answer

---

## 7. Milestones

1. **Week 1–2:** Introspection + retriever, validated against Chinook (fast iteration loop)
2. **Week 3:** Validator + cost estimator + executor, safety test suite
3. **Week 4:** Self-correction loop
4. **Week 5:** Load FEC data, build eval question set, run benchmark
5. **Week 6:** Load Census ACS data, run benchmark, tune retriever for cross-schema generalization
6. **Week 7:** CLI polish, SDK packaging, README + demo GIF
7. **Week 8:** Publish, write launch post (Hacker News / r/PostgreSQL angle: "text-to-SQL that won't nuke your prod DB")

---

## 8. Open Questions

- Retriever backend: pgvector (dogfooding Postgres) vs. a lightweight in-memory embedding index for schema-scale data (schemas are small enough that in-memory may be sufficient and simpler to ship)
- How much of the Mastra orchestration layer to expose vs. abstract away for SDK consumers
- Whether to support MySQL/SQLite later for broader adoption, or stay Postgres-only for v1 to keep guardrail logic simple
