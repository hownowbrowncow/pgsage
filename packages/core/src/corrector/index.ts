/**
 * Corrector
 *
 * Error-driven re-planning loop: on execution error or a suspicious zero-row
 * result, re-invokes the planner with the failure context, capped at N retries.
 *
 * Not yet implemented — Phase 4.
 */

export interface CorrectionAttempt {
  attempt: number;
  sql: string;
  error?: string;
}

export function correct(_question: string, _priorAttempts: CorrectionAttempt[]): Promise<string> {
  return Promise.reject(new Error("Not implemented: corrector.correct()"));
}
