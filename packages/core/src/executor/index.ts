/**
 * Executor
 *
 * Executes validated, cost-checked SQL against a read-only, pooled, timeout-bound
 * Postgres connection (the `pgsage_readonly` role).
 *
 * Not yet implemented — Phase 3.
 */

export interface ExecutionResult {
  rows: Record<string, unknown>[];
  rowCount: number;
}

export function execute(_sql: string): Promise<ExecutionResult> {
  return Promise.reject(new Error("Not implemented: executor.execute()"));
}
