/**
 * Frontend query types.
 *
 * Re-exports the SDK's QueryResponse shape and adds client-only fields
 * for UI state management (toggle states, question echo, unique id).
 */

import type { DisplayHint } from "@pgsage/core";

/** The shape returned by the /api/query SSE result event. */
export interface QueryResponse {
  answer: string;
  sql: string;
  assumptions: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  fields: string[];
  truncated: boolean;
  attempts: { sql: string; error: string }[];
  displayHint: DisplayHint;
}

/** A query result enriched with client-side UI state. */
export interface QueryResult extends QueryResponse {
  /** Unique identifier (Date.now() at arrival). */
  id: number;
  /** The original question the user typed. */
  question: string;
  /** Whether the SQL panel is expanded. */
  sqlOpen: boolean;
  /** Whether the data table panel is expanded. */
  tableOpen: boolean;
}

/** Top-level state managed by the useQuery hook. */
export interface QueryState {
  loading: boolean;
  /** Current pipeline step number (0–4, matches SDK onProgress steps). */
  step: number;
  /** Human-readable label for the current step, from the SSE status event. */
  stepLabel: string;
  /** Milliseconds elapsed since the query was submitted (updated ~10x/s). */
  elapsedMs: number;
  results: QueryResult[];
  error: string | null;
  /** The last successfully submitted question (for "try again"). */
  lastQuestion: string;
}

/** SSE status event payload. */
export interface StatusEvent {
  step: number;
  label: string;
}

/** SSE error event payload. */
export interface ErrorEvent {
  message: string;
}
