/**
 * Planner
 *
 * Calls Claude with the retrieved schema context + few-shot examples to
 * generate a SQL query plus stated assumptions about ambiguous terms.
 *
 * Not yet implemented — Phase 2.
 */

export interface PlanResult {
  sql: string;
  assumptions: string[];
}

export function plan(_question: string): Promise<PlanResult> {
  return Promise.reject(new Error("Not implemented: planner.plan()"));
}
