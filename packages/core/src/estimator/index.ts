/**
 * Estimator
 *
 * Wraps `EXPLAIN (FORMAT JSON)` to estimate query cost/row scan volume before
 * execution, and applies a configurable rejection threshold.
 *
 * Not yet implemented — Phase 3.
 */

export interface CostEstimate {
  estimatedRows: number;
  exceedsThreshold: boolean;
}

export function estimateCost(_sql: string): Promise<CostEstimate> {
  return Promise.reject(new Error("Not implemented: estimator.estimateCost()"));
}
