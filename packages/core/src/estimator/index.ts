/**
 * Estimator
 *
 * Wraps `EXPLAIN (FORMAT JSON)` to estimate query cost and row-scan volume
 * before execution, applying configurable rejection thresholds.
 *
 * The estimator is created via a factory function that accepts a pg Pool so
 * that callers control connection lifecycle. The pool should be a read-write
 * pool (EXPLAIN does not require write privileges, but the pgsage_readonly
 * role can run EXPLAIN as well).
 */

import type pg from "pg";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface EstimatorConfig {
  /** pg Pool used to run EXPLAIN queries. */
  pool: InstanceType<typeof pg.Pool>;
  /**
   * Maximum allowed planner cost units before the query is flagged.
   * PostgreSQL's cost model is unitless but roughly corresponds to sequential
   * 8 KB page reads. Default: 1_000_000.
   */
  costThreshold?: number;
  /**
   * Maximum estimated row count before the query is flagged.
   * Default: 500_000.
   */
  rowThreshold?: number;
}

export interface CostEstimate {
  /** Top-level planner "Total Cost" from EXPLAIN (FORMAT JSON). */
  estimatedCost: number;
  /** Top-level "Plan Rows" from EXPLAIN (FORMAT JSON). */
  estimatedRows: number;
  /** True when estimatedCost > costThreshold OR estimatedRows > rowThreshold. */
  exceedsThreshold: boolean;
  /** Human-readable reason when exceedsThreshold is true. */
  thresholdReason?: string;
}

export interface Estimator {
  estimate(sql: string): Promise<CostEstimate>;
}

// ---------------------------------------------------------------------------
// Internal types matching the EXPLAIN JSON shape
// ---------------------------------------------------------------------------

interface ExplainPlanNode {
  "Total Cost": number;
  "Plan Rows": number;
  [key: string]: unknown;
}

interface ExplainPlanRow {
  Plan: ExplainPlanNode;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

const DEFAULT_COST_THRESHOLD = 1_000_000;
const DEFAULT_ROW_THRESHOLD = 500_000;

/**
 * Create an Estimator that runs `EXPLAIN (FORMAT JSON)` against the provided
 * pool and compares the result against the configured thresholds.
 *
 * @example
 * ```ts
 * const estimator = createEstimator({ pool, costThreshold: 100_000 });
 * const result = await estimator.estimate("SELECT * FROM public.estimates");
 * if (result.exceedsThreshold) throw new Error(result.thresholdReason);
 * ```
 */
export function createEstimator(config: EstimatorConfig): Estimator {
  const costThreshold = config.costThreshold ?? DEFAULT_COST_THRESHOLD;
  const rowThreshold = config.rowThreshold ?? DEFAULT_ROW_THRESHOLD;

  return {
    async estimate(sql: string): Promise<CostEstimate> {
      const res = await config.pool.query<{ "QUERY PLAN": ExplainPlanRow[] }>(
        `EXPLAIN (FORMAT JSON) ${sql}`,
      );

      const plan = res.rows[0]?.["QUERY PLAN"]?.[0];
      if (!plan) {
        throw new Error("EXPLAIN returned no plan rows — the SQL may be invalid.");
      }

      const estimatedCost = plan.Plan["Total Cost"];
      const estimatedRows = plan.Plan["Plan Rows"];

      const costExceeded = estimatedCost > costThreshold;
      const rowsExceeded = estimatedRows > rowThreshold;
      const exceedsThreshold = costExceeded || rowsExceeded;

      let thresholdReason: string | undefined;
      if (costExceeded && rowsExceeded) {
        thresholdReason = `Query exceeds both cost threshold (${estimatedCost.toFixed(2)} > ${costThreshold}) and row threshold (${estimatedRows} > ${rowThreshold}).`;
      } else if (costExceeded) {
        thresholdReason = `Query exceeds cost threshold (${estimatedCost.toFixed(2)} > ${costThreshold}).`;
      } else if (rowsExceeded) {
        thresholdReason = `Query exceeds row threshold (${estimatedRows} > ${rowThreshold}).`;
      }

      return { estimatedCost, estimatedRows, exceedsThreshold, thresholdReason };
    },
  };
}
