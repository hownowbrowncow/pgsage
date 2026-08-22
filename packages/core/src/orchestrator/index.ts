/**
 * Orchestrator
 *
 * Ties retriever → planner → validator → estimator → executor → corrector
 * into a single agent loop and exposes the SDK's primary entrypoint:
 * `agent.query(question)`.
 *
 * Each stage is composable — callers can import individual stage factories
 * directly if they need finer control. The orchestrator just wires them up
 * with sensible defaults.
 */

import type pg from "pg";
import type { EmbeddingProvider } from "../embeddings/index.js";
import { retrieve } from "../retriever/index.js";
import { createPlanner } from "../planner/index.js";
import { validate } from "../validator/index.js";
import { createEstimator } from "../estimator/index.js";
import { createExecutor } from "../executor/index.js";
import { createCorrector } from "../corrector/index.js";
import type { PlanResult } from "../planner/index.js";
import type { ExecutionResult } from "../executor/index.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface OrchestratorConfig {
  /**
   * Read-write pg Pool — used for retrieval (pgvector similarity search)
   * and cost estimation (EXPLAIN). Typically connects as the pgsage app role.
   */
  pool: InstanceType<typeof pg.Pool>;
  /**
   * Read-only pg Pool — used exclusively by the executor. Should connect as
   * the pgsage_readonly role (no write/DDL privileges).
   */
  readonlyPool: InstanceType<typeof pg.Pool>;
  /** Embedding provider used to embed the question for pgvector retrieval. */
  embedder: EmbeddingProvider;
  /**
   * Mastra model router string for the planner.
   * @default "anthropic/claude-sonnet-4-6"
   */
  model?: string;
  /** Number of schema chunks to retrieve. Default: 10. */
  topK?: number;
  /** Maximum planner cost threshold for EXPLAIN. Default: 1_000_000. */
  costThreshold?: number;
  /** Maximum estimated rows threshold for EXPLAIN. Default: 500_000. */
  rowThreshold?: number;
  /** Maximum rows returned by the executor. Default: 500. */
  rowLimit?: number;
  /** Per-query statement timeout in ms. Default: 30_000. */
  statementTimeout?: number;
  /** Maximum self-correction retries. Default: 3. */
  maxRetries?: number;
}

export interface QueryResponse {
  /** Natural-language answer synthesised from the SQL result. */
  answer: string;
  /** The final SQL that was executed. */
  sql: string;
  /** Assumptions the planner stated about ambiguous terms. */
  assumptions: string[];
  /** The raw rows returned by the executor. */
  rows: Record<string, unknown>[];
  /** Row count of the returned result set. */
  rowCount: number;
  /** Column names in result order. */
  fields: string[];
  /** True when the result was truncated at the row limit. */
  truncated: boolean;
  /** All prior failed attempts (empty when first plan succeeded). */
  attempts: { sql: string; error: string }[];
}

export interface Agent {
  query(question: string): Promise<QueryResponse>;
}

// ---------------------------------------------------------------------------
// Internal: simple NL answer generator
// ---------------------------------------------------------------------------

/**
 * Builds a concise natural-language answer from the execution result.
 * This is intentionally simple — a future "Explainer" stage can replace it
 * with a full LLM-generated narrative.
 */
function buildAnswer(
  question: string,
  plan: PlanResult,
  result: ExecutionResult,
): string {
  if (result.rowCount === 0) {
    return `No results found for: "${question}".`;
  }

  const assumptionNote =
    plan.assumptions.length > 0
      ? ` Assumptions: ${plan.assumptions.join("; ")}.`
      : "";

  const truncationNote = result.truncated
    ? ` (Result truncated — showing first ${result.rowCount} rows.)`
    : "";

  return (
    `Found ${result.rowCount} result${result.rowCount === 1 ? "" : "s"} for: "${question}".` +
    assumptionNote +
    truncationNote
  );
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Create the pgsage agent. All stage instances are created once and reused
 * across query() calls.
 *
 * @example
 * ```ts
 * const agent = createAgent({
 *   pool,
 *   readonlyPool,
 *   embedder: new VoyageEmbeddingProvider({ apiKey: process.env.VOYAGE_API_KEY }),
 * });
 * const response = await agent.query("What is the median household income in RI?");
 * ```
 */
export function createAgent(config: OrchestratorConfig): Agent {
  const topK = config.topK ?? 10;

  const planner = createPlanner({ model: config.model });

  const estimator = createEstimator({
    pool: config.pool,
    costThreshold: config.costThreshold,
    rowThreshold: config.rowThreshold,
  });

  const executor = createExecutor({
    pool: config.readonlyPool,
    rowLimit: config.rowLimit,
    statementTimeout: config.statementTimeout,
  });

  const corrector = createCorrector({
    planner,
    maxRetries: config.maxRetries,
  });

  return {
    async query(question: string): Promise<QueryResponse> {
      // 1. Retrieve relevant schema chunks via pgvector similarity search
      const context = await retrieve(config.pool, question, config.embedder, { topK });

      // 2. Generate the initial SQL plan
      const initialPlan = await planner.plan(question, context);

      // 3. Build the execute pipeline: validate → estimate → execute
      const executePipeline = async (sql: string): Promise<ExecutionResult> => {
        // 3a. AST safety validation
        const validation = validate(sql);
        if (!validation.valid) {
          throw new Error(`Validation failed: ${validation.reason ?? "unknown reason"}`);
        }

        // 3b. Cost estimation (reject if too expensive)
        const estimate = await estimator.estimate(sql);
        if (estimate.exceedsThreshold) {
          throw new Error(`Cost check failed: ${estimate.thresholdReason ?? "exceeds threshold"}`);
        }

        // 3c. Execute on the read-only pool
        return executor.execute(sql);
      };

      // 4. Run through the corrector (handles retries on error / zero-row bug)
      const correction = await corrector.correct(
        question,
        context,
        initialPlan,
        executePipeline,
      );

      if (correction.exhausted) {
        throw new Error(
          `pgsage could not produce a valid query after ${config.maxRetries ?? 3} retries. ` +
            `Last error: ${correction.attempts.at(-1)?.error ?? "unknown"}`,
        );
      }

      // 5. Get the final execution result (re-execute the winning plan)
      const finalResult = await executePipeline(correction.plan.sql);

      return {
        answer: buildAnswer(question, correction.plan, finalResult),
        sql: correction.plan.sql,
        assumptions: correction.plan.assumptions,
        rows: finalResult.rows,
        rowCount: finalResult.rowCount,
        fields: finalResult.fields,
        truncated: finalResult.truncated,
        attempts: correction.attempts,
      };
    },
  };
}

/**
 * Convenience function export for the simple single-pool case.
 * Intentionally thin — callers who need full control should use createAgent().
 *
 * Satisfies the index.ts `queryAgent` re-export.
 */
export function query(_question: string): Promise<QueryResponse> {
  return Promise.reject(
    new Error(
      "Use createAgent(config).query(question) instead of the bare query() function. " +
        "The bare function requires pool, embedder, and model configuration.",
    ),
  );
}
