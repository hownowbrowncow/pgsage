/**
 * Types for the pgsage evaluation harness.
 *
 * Three layers:
 *   1. EvalQuestion  — a question + its validation spec (what "correct" means)
 *   2. EvalResult    — the graded outcome for one question after running the agent
 *   3. Scoreboard    — aggregate metrics + all individual results
 */

// ---------------------------------------------------------------------------
// Validation specs
// ---------------------------------------------------------------------------

/**
 * The agent's SQL simply needs to execute without error.
 * Used for ambiguous questions where any reasonable interpretation is valid.
 */
export interface SqlExecutesValidation {
  type: "sql_executes";
}

/**
 * The result set must have a row count within [min, max].
 * Omit max for open-ended "at least N rows" checks.
 */
export interface RowCountValidation {
  type: "row_count";
  min: number;
  max?: number;
}

/**
 * A specific field in the agent's first result row must satisfy an operator
 * against the expected value.
 *
 * For numeric comparisons an optional tolerance (absolute delta) is supported
 * to allow for floating-point imprecision and minor data-version drift.
 */
export interface ContainsValueValidation {
  type: "contains_value";
  field: string;
  operator: "eq" | "gte" | "lte" | "between";
  value: unknown;
  /** Only used with operator "between": [lo, hi] */
  range?: [number, number];
  /** Absolute numeric tolerance for "eq" comparisons. Default: 0. */
  tolerance?: number;
}

/**
 * Run a known-correct SQL query against the DB and compare key fields of
 * every ground-truth row against the agent's result. The agent must return
 * at least as many rows as the ground truth.
 *
 * This is the primary strategy for simple lookups and ranking questions —
 * the ground truth is always derived from the actual loaded data, so it
 * survives data reloads and vintage changes without manual updates.
 */
export interface SpotCheckValidation {
  type: "spot_check";
  /** Known-correct SQL to run as ground truth. Must return at least 1 row. */
  sql: string;
  /** Fields to compare between each ground-truth row and its agent row. */
  compareFields: string[];
  /**
   * true (default): agent row i must match ground-truth row i — use for
   * rankings. false: each ground-truth row must match a distinct agent row
   * in any order.
   */
  ordered?: boolean;
  /**
   * Absolute numeric tolerance applied to all numeric compareFields.
   * Useful when the agent rounds or formats numbers slightly differently.
   * Default: 0.
   */
  tolerance?: number;
}

/**
 * The agent must surface at least minCount assumptions.
 * Used to validate that ambiguous questions trigger the assumption-surfacing
 * behaviour rather than silently picking one interpretation.
 */
export interface AssumptionsPresentValidation {
  type: "assumptions_present";
  /** Minimum number of assumption strings required. Default: 1. */
  minCount?: number;
}

/**
 * All sub-checks must pass.
 * Allows combining e.g. row_count + spot_check for ranking questions.
 */
export interface CompoundValidation {
  type: "compound";
  checks: Validation[];
}

export type Validation =
  | SqlExecutesValidation
  | RowCountValidation
  | ContainsValueValidation
  | SpotCheckValidation
  | AssumptionsPresentValidation
  | CompoundValidation;

// ---------------------------------------------------------------------------
// Question
// ---------------------------------------------------------------------------

export type QuestionCategory = "simple" | "ranking" | "cross_category" | "ambiguous";

export type VariableCategory =
  | "income"
  | "poverty"
  | "housing"
  | "employment"
  | "demographics"
  | "education"
  | "transportation"
  | "health_insurance";

export interface EvalQuestion {
  /** Unique identifier, e.g. "simple-01". Used in logs and the report. */
  id: string;
  /** The natural-language question passed to the agent. */
  question: string;
  /** Broad question category for grouping in the report. */
  category: QuestionCategory;
  /** Which Census variable categories the question touches. */
  variableCategories: VariableCategory[];
  /** How to determine whether the agent's response is correct. */
  validation: Validation;
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

export type EvalStatus = "pass" | "fail" | "error";

export interface EvalResult {
  /** Matches EvalQuestion.id. */
  id: string;
  question: string;
  category: QuestionCategory;
  status: EvalStatus;
  /** Wall-clock duration of agent.query() in milliseconds. */
  durationMs: number;
  /** The SQL the agent produced (null if it threw before producing one). */
  sql: string | null;
  /** Assumptions the agent surfaced. */
  assumptions: string[];
  /** Number of rows returned. */
  rowCount: number;
  /**
   * Number of self-correction retries needed (0 = first plan succeeded).
   * Derived from QueryResponse.attempts.length.
   */
  retries: number;
  /** Error message if status === "error". */
  error: string | null;
  /** Human-readable explanation of why the result passed or failed. */
  validationDetails: string;
}

// ---------------------------------------------------------------------------
// Scoreboard
// ---------------------------------------------------------------------------

export interface ScoreboardMetrics {
  /** % of questions where the agent produced SQL that executed without error. */
  executionSuccessRate: number;
  /** % of questions whose result passed the validation spec. */
  resultCorrectnessRate: number;
  /**
   * % of ambiguous-category questions that surfaced at least one assumption.
   * NaN if there are no ambiguous questions.
   */
  assumptionAccuracyRate: number;
  /**
   * Of questions that required at least one self-correction retry,
   * % that ultimately succeeded.
   * NaN if no questions triggered a retry.
   */
  selfCorrectionRecoveryRate: number;
  /** Average wall-clock duration across all questions (ms). */
  avgDurationMs: number;
  /** Median wall-clock duration across all questions (ms). */
  medianDurationMs: number;
}

export interface Scoreboard {
  /** ISO-8601 timestamp of when the eval run started. */
  timestamp: string;
  /** Model identifier used by the planner. */
  model: string;
  totalQuestions: number;
  passed: number;
  failed: number;
  errored: number;
  metrics: ScoreboardMetrics;
  results: EvalResult[];
}
