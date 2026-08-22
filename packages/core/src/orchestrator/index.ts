/**
 * Orchestrator
 *
 * Ties introspector → retriever → planner → validator → estimator → executor →
 * corrector → explainer into a single agent loop (Mastra-based). Exposes the
 * SDK's primary entrypoint: `agent.query(question)`.
 *
 * Not yet implemented — Phase 2+.
 */

export interface QueryResponse {
  answer: string;
  sql: string;
  assumptions: string[];
}

export function query(_question: string): Promise<QueryResponse> {
  return Promise.reject(new Error("Not implemented: orchestrator.query()"));
}
