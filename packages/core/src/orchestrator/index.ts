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
import { createExplainer } from "../explainer/index.js";
import type { DisplayHint } from "../planner/index.js";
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
  /**
   * Mastra model router string for the explainer (answer generation).
   * Defaults to the same model used for the planner.
   */
  explainerModel?: string;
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
  /**
   * Suggested UI visualization layout chosen by the planner.
   * - `"big"` — single scalar answer
   * - `"statrow"` — 2–4 related metrics side by side
   * - `"bar"` — ranked list of one metric across many geographies
   * - `"grouped"` — two-series comparison across geographies
   * - `"table"` — general tabular fallback
   */
  displayHint: DisplayHint;
}

/** Options for a single query() call. */
export interface QueryOptions {
  /**
   * Optional progress callback, fired before each pipeline stage.
   * The step number and label are provided for display purposes.
   * Steps in order:
   *   0 — Searching schema
   *   1 — Generating SQL
   *   2 — Validating & executing
   *   3 — Correcting query  (only emitted when a retry occurs)
   *   4 — Summarizing results
   */
  onProgress?: (step: number, label: string) => void;
}

export interface Agent {
  query(question: string, options?: QueryOptions): Promise<QueryResponse>;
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

  const explainer = createExplainer({
    model: config.explainerModel ?? config.model,
  });

  return {
    async query(question: string, options: QueryOptions = {}): Promise<QueryResponse> {
      const progress = options.onProgress ?? (() => undefined);

      // Step 0: Retrieve relevant schema chunks via pgvector similarity search
      progress(0, "Searching schema\u2026");
      const context = await retrieve(config.pool, question, config.embedder, { topK });

      // Step 1: Generate the initial SQL plan
      progress(1, "Generating SQL\u2026");
      const initialPlan = await planner.plan(question, context);

      // Step 2: Emit before the first execute attempt
      progress(2, "Validating & executing\u2026");

      // Build the execute pipeline: validate → estimate → execute
      // (Used by both the corrector and the final execution)
      const executePipeline = async (sql: string): Promise<ExecutionResult> => {
        // 2a. AST safety validation
        const validation = validate(sql);
        if (!validation.valid) {
          throw new Error(`Validation failed: ${validation.reason ?? "unknown reason"}`);
        }

        // 2b. Cost estimation (reject if too expensive)
        const estimate = await estimator.estimate(sql);
        if (estimate.exceedsThreshold) {
          throw new Error(`Cost check failed: ${estimate.thresholdReason ?? "exceeds threshold"}`);
        }

        // 2c. Execute on the read-only pool
        return executor.execute(sql);
      };

      // Step 3 (conditional): Run through the corrector
      // The corrector emits step 3 ("Correcting query…") only when it retries.
      let correctorAttempt = 0;
      const correction = await corrector.correct(
        question,
        context,
        initialPlan,
        async (sql: string) => {
          // Emit "Correcting" on second+ attempts (first attempt is covered by step 2 above)
          if (correctorAttempt > 0) {
            progress(3, "Correcting query\u2026");
          }
          correctorAttempt++;
          return executePipeline(sql);
        },
      );

      if (correction.exhausted) {
        throw new Error(
          `pgsage could not produce a valid query after ${config.maxRetries ?? 3} retries. ` +
            `Last error: ${correction.attempts.at(-1)?.error ?? "unknown"}`,
        );
      }

      // Final execution: re-run the winning plan to get the result rows
      const finalResult = await executePipeline(correction.plan.sql);

      // Step 4: Generate a natural-language answer via the explainer LLM
      progress(4, "Summarizing results\u2026");
      const answer = await explainer.explain({
        question,
        sql: correction.plan.sql,
        assumptions: correction.plan.assumptions,
        displayHint: correction.plan.displayHint,
        fields: finalResult.fields,
        rows: finalResult.rows,
        rowCount: finalResult.rowCount,
        truncated: finalResult.truncated,
      });

      return {
        answer,
        sql: correction.plan.sql,
        assumptions: correction.plan.assumptions,
        displayHint: correction.plan.displayHint,
        rows: finalResult.rows,
        rowCount: finalResult.rowCount,
        fields: finalResult.fields,
        truncated: finalResult.truncated,
        attempts: correction.attempts,
      };
    },
  };
}


