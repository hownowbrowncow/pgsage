/**
 * Corrector
 *
 * Error-driven re-planning loop: on execution error or a suspicious zero-row
 * result, re-invokes the planner with the failure context appended to the
 * prompt (via PlanOptions.errorContext), capped at maxRetries attempts.
 *
 * Zero-row heuristic: zero rows from a broad aggregation (no WHERE clause
 * with specific values) is flagged as a likely query bug and triggers a retry.
 * Zero rows from a query with specific WHERE filters is treated as a
 * legitimately empty result and returned as-is.
 */

import type { Planner, PlanResult, PriorAttempt } from "../planner/index.js";
import type { RetrievedSchemaChunk } from "../retriever/index.js";
import type { ExecutionResult } from "../executor/index.js";
import { parse } from "pgsql-ast-parser";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface CorrectorConfig {
  /** The planner instance used to generate correction attempts. */
  planner: Planner;
  /**
   * Maximum number of re-plan attempts before giving up.
   * Default: 3.
   */
  maxRetries?: number;
}

interface CorrectionBase {
  /** The final PlanResult (may be the original if no correction was needed). */
  plan: PlanResult;
  /**
   * All prior attempts including failures, in order. Empty when the first
   * plan succeeded.
   */
  attempts: PriorAttempt[];
}

export type CorrectionResult =
  | (CorrectionBase & {
      exhausted: false;
      /** The execution result of the winning plan — reuse it, don't re-run. */
      result: ExecutionResult;
    })
  | (CorrectionBase & {
      /** The corrector gave up after maxRetries without a clean result. */
      exhausted: true;
      result?: undefined;
    });

export interface Corrector {
  /**
   * Given a question, schema context, and an initial plan result, run the
   * plan through validation/execution and re-plan on failure up to maxRetries.
   *
   * The `execute` callback encapsulates the validate → estimate → execute
   * pipeline. It should throw on SQL errors (rejected promise) or resolve
   * to an ExecutionResult. The corrector decides whether a zero-row result
   * warrants a retry based on the zero-row heuristic.
   */
  correct(
    question: string,
    context: RetrievedSchemaChunk[],
    initialPlan: PlanResult,
    execute: (sql: string) => Promise<ExecutionResult>,
  ): Promise<CorrectionResult>;
}

// ---------------------------------------------------------------------------
// Zero-row heuristic
// ---------------------------------------------------------------------------

/**
 * Returns true when a zero-row result is likely a query bug rather than a
 * legitimately empty result.
 *
 * Heuristic: if the top-level query has no WHERE clause (or the WHERE clause
 * contains no literal value comparisons), a zero-row result from what should
 * be an aggregation or full-table query is suspicious. If there are specific
 * literal filters (WHERE county_name = 'Providence County'), the empty result
 * is more likely legitimate.
 *
 * Conservatively returns false (don't retry) when parsing fails.
 */
export function isLikelyZeroRowBug(sql: string): boolean {
  try {
    const stmts = parse(sql);
    const stmt = stmts[0];
    if (!stmt) return false;

    // Unwrap WITH statements to their inner SELECT
    const selectStmt =
      stmt.type === "with"
        ? stmt.in
        : stmt.type === "select"
          ? stmt
          : null;

    if (!selectStmt || selectStmt.type !== "select") return false;

    // If there's no WHERE clause at all, a zero-row result is suspicious
    if (!("where" in selectStmt) || selectStmt.where == null) return true;

    // If there IS a WHERE clause, conservatively trust it — the result may
    // legitimately be empty for those specific filter values.
    return false;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

const DEFAULT_MAX_RETRIES = 3;

/**
 * Create a Corrector that wraps a Planner in a retry loop.
 *
 * @example
 * ```ts
 * const corrector = createCorrector({ planner, maxRetries: 3 });
 * const result = await corrector.correct(question, context, initialPlan, executeFn);
 * if (result.exhausted) throw new Error("Could not produce a valid query.");
 * ```
 */
export function createCorrector(config: CorrectorConfig): Corrector {
  const maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;

  return {
    async correct(
      question: string,
      context: RetrievedSchemaChunk[],
      initialPlan: PlanResult,
      execute: (sql: string) => Promise<ExecutionResult>,
    ): Promise<CorrectionResult> {
      const attempts: PriorAttempt[] = [];
      let currentPlan = initialPlan;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        // Attempt execution of the current plan
        let execResult: ExecutionResult;
        try {
          execResult = await execute(currentPlan.sql);
        } catch (err) {
          // Execution error — record the attempt and re-plan if retries remain
          const error = err instanceof Error ? err.message : String(err);
          attempts.push({ sql: currentPlan.sql, error });

          if (attempt >= maxRetries) {
            return { plan: currentPlan, attempts, exhausted: true };
          }

          currentPlan = await config.planner.plan(question, context, {
            errorContext: attempts,
          });
          continue;
        }

        // Execution succeeded — check the zero-row heuristic
        if (execResult.rowCount === 0 && isLikelyZeroRowBug(currentPlan.sql)) {
          const error =
            "Query returned 0 rows from a query with no WHERE filters — " +
            "this is likely a schema mismatch or incorrect table reference.";
          attempts.push({ sql: currentPlan.sql, error });

          if (attempt >= maxRetries) {
            return { plan: currentPlan, attempts, exhausted: true };
          }

          currentPlan = await config.planner.plan(question, context, {
            errorContext: attempts,
          });
          continue;
        }

        // Clean result — return it (with any accumulated prior attempts)
        return { plan: currentPlan, attempts, exhausted: false, result: execResult };
      }

      // Should be unreachable but TypeScript needs it
      return { plan: currentPlan, attempts, exhausted: true };
    },
  };
}
