/**
 * Grader — pure functions for scoring an agent QueryResponse against an
 * EvalQuestion's validation spec.
 *
 * No database or LLM calls. All DB-side spot-check queries are executed by
 * the runner before calling grade(), which receives the ground-truth rows
 * as a plain argument.
 */

import type { orchestrator } from "@pgsage/core";

type QueryResponse = Awaited<
  ReturnType<ReturnType<typeof orchestrator.createAgent>["query"]>
>;
import type {
  EvalQuestion,
  EvalStatus,
  Validation,
  SpotCheckValidation,
} from "./types.js";

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface GradeResult {
  status: EvalStatus;
  details: string;
}

/**
 * Score a single query response against the question's validation spec.
 *
 * @param question       The eval question (contains the validation spec).
 * @param response       The agent's QueryResponse (or null if it threw).
 * @param error          The error message if the agent threw, else null.
 * @param spotCheckRows  Ground-truth rows for spot_check validations,
 *                       keyed by the spot-check SQL string. The runner is
 *                       responsible for pre-fetching these.
 */
export function grade(
  question: EvalQuestion,
  response: QueryResponse | null,
  error: string | null,
  spotCheckRows: Map<string, Record<string, unknown>[]>,
): GradeResult {
  // If the agent threw entirely, it's an error regardless of validation type.
  if (response === null) {
    return {
      status: "error",
      details: `Agent threw: ${error ?? "unknown error"}`,
    };
  }

  return gradeValidation(question.validation, response, spotCheckRows);
}

// ---------------------------------------------------------------------------
// Internal: dispatch per validation type
// ---------------------------------------------------------------------------

function gradeValidation(
  validation: Validation,
  response: QueryResponse,
  spotCheckRows: Map<string, Record<string, unknown>[]>,
): GradeResult {
  switch (validation.type) {
    case "sql_executes":
      return gradeSqlExecutes(response);

    case "row_count":
      return gradeRowCount(response, validation.min, validation.max);

    case "contains_value":
      return gradeContainsValue(
        response,
        validation.field,
        validation.operator,
        validation.value,
        validation.range,
        validation.tolerance,
      );

    case "spot_check":
      return gradeSpotCheck(response, validation, spotCheckRows);

    case "assumptions_present":
      return gradeAssumptionsPresent(response, validation.minCount ?? 1);

    case "compound":
      return gradeCompound(validation.checks, response, spotCheckRows);
  }
}

// ---------------------------------------------------------------------------
// sql_executes
// ---------------------------------------------------------------------------

function gradeSqlExecutes(_response: QueryResponse): GradeResult {
  // If we have a response at all, the SQL executed without throwing.
  // (Errors are caught before grade() is called and passed as error=string.)
  return { status: "pass", details: "SQL executed successfully" };
}

// ---------------------------------------------------------------------------
// row_count
// ---------------------------------------------------------------------------

function gradeRowCount(
  response: QueryResponse,
  min: number,
  max?: number,
): GradeResult {
  const n = response.rowCount;
  if (n < min) {
    return {
      status: "fail",
      details: `Expected ≥${min} rows, got ${n}`,
    };
  }
  if (max !== undefined && n > max) {
    return {
      status: "fail",
      details: `Expected ≤${max} rows, got ${n}`,
    };
  }
  const rangeDesc =
    max !== undefined ? `[${min}, ${max}]` : `≥${min}`;
  return {
    status: "pass",
    details: `Row count ${n} is within expected range ${rangeDesc}`,
  };
}

// ---------------------------------------------------------------------------
// contains_value
// ---------------------------------------------------------------------------

function gradeContainsValue(
  response: QueryResponse,
  field: string,
  operator: "eq" | "gte" | "lte" | "between",
  value: unknown,
  range?: [number, number],
  tolerance = 0,
): GradeResult {
  const firstRow = response.rows[0];
  if (firstRow === undefined) {
    return { status: "fail", details: "No rows returned" };
  }

  // Find the field case-insensitively
  const key = findFieldKey(firstRow, field);
  if (key === null) {
    return {
      status: "fail",
      details: `Field "${field}" not found in result (available: ${Object.keys(firstRow).join(", ")})`,
    };
  }

  const actual = toNumber(firstRow[key]);

  if (operator === "eq") {
    const expected = toNumber(value);
    if (actual === null || expected === null) {
      return {
        status: "fail",
        details: `Cannot numeric-compare: actual=${String(firstRow[key])}, expected=${String(value)}`,
      };
    }
    if (Math.abs(actual - expected) <= tolerance) {
      return {
        status: "pass",
        details: `${field} = ${actual} (expected ${expected} ±${tolerance})`,
      };
    }
    return {
      status: "fail",
      details: `${field} = ${actual} is outside expected ${expected} ±${tolerance}`,
    };
  }

  if (operator === "gte") {
    const threshold = toNumber(value);
    if (actual === null || threshold === null) {
      return { status: "fail", details: "Non-numeric value for gte check" };
    }
    return actual >= threshold
      ? { status: "pass", details: `${field} = ${actual} ≥ ${threshold}` }
      : { status: "fail", details: `${field} = ${actual} is below ${threshold}` };
  }

  if (operator === "lte") {
    const threshold = toNumber(value);
    if (actual === null || threshold === null) {
      return { status: "fail", details: "Non-numeric value for lte check" };
    }
    return actual <= threshold
      ? { status: "pass", details: `${field} = ${actual} ≤ ${threshold}` }
      : { status: "fail", details: `${field} = ${actual} exceeds ${threshold}` };
  }

  if (operator === "between") {
    if (range === undefined) {
      return { status: "fail", details: "between operator requires a range" };
    }
    const [lo, hi] = range;
    if (actual === null) {
      return { status: "fail", details: "Non-numeric value for between check" };
    }
    return actual >= lo && actual <= hi
      ? { status: "pass", details: `${field} = ${actual} is within [${lo}, ${hi}]` }
      : { status: "fail", details: `${field} = ${actual} is outside [${lo}, ${hi}]` };
  }

  return { status: "fail", details: `Unknown operator: ${String(operator)}` };
}

// ---------------------------------------------------------------------------
// spot_check
// ---------------------------------------------------------------------------

function gradeSpotCheck(
  response: QueryResponse,
  validation: SpotCheckValidation,
  spotCheckRows: Map<string, Record<string, unknown>[]>,
): GradeResult {
  const groundTruth = spotCheckRows.get(normalizeSql(validation.sql));
  if (groundTruth === undefined) {
    return {
      status: "error",
      details: "Spot-check ground-truth rows were not pre-fetched by the runner",
    };
  }
  if (groundTruth.length === 0) {
    return {
      status: "error",
      details: "Spot-check SQL returned 0 rows — check the query",
    };
  }

  if (response.rows.length === 0) {
    return { status: "fail", details: "Agent returned 0 rows" };
  }
  if (response.rows.length < groundTruth.length) {
    return {
      status: "fail",
      details: `Agent returned ${response.rows.length} rows; ground truth has ${groundTruth.length}`,
    };
  }

  const tolerance = validation.tolerance ?? 0;
  const fields = validation.compareFields;
  const failures =
    validation.ordered === false
      ? compareUnordered(groundTruth, response.rows, fields, tolerance)
      : compareOrdered(groundTruth, response.rows, fields, tolerance);

  if (failures.length > 0) {
    return { status: "fail", details: failures.join("; ") };
  }
  const rowNote = groundTruth.length > 1 ? ` across ${groundTruth.length} rows` : "";
  return {
    status: "pass",
    details: `Spot-check passed for fields: ${fields.join(", ")}${rowNote}`,
  };
}

/** Row i of the agent result must match ground-truth row i. */
function compareOrdered(
  truthRows: Record<string, unknown>[],
  agentRows: Record<string, unknown>[],
  fields: string[],
  tolerance: number,
): string[] {
  const failures: string[] = [];
  truthRows.forEach((truthRow, i) => {
    const rowFailures = compareRow(truthRow, agentRows[i]!, fields, tolerance);
    const prefix = truthRows.length > 1 ? `row ${i + 1}: ` : "";
    failures.push(...rowFailures.map((f) => prefix + f));
  });
  return failures;
}

/** Every ground-truth row must match a distinct agent row, in any order. */
function compareUnordered(
  truthRows: Record<string, unknown>[],
  agentRows: Record<string, unknown>[],
  fields: string[],
  tolerance: number,
): string[] {
  const unused = new Set(agentRows.keys());
  const failures: string[] = [];
  for (const truthRow of truthRows) {
    const match = [...unused].find(
      (j) => compareRow(truthRow, agentRows[j]!, fields, tolerance).length === 0,
    );
    if (match === undefined) {
      failures.push(`no agent row matches ${describeRow(truthRow, fields)}`);
    } else {
      unused.delete(match);
    }
  }
  return failures;
}

function describeRow(row: Record<string, unknown>, fields: string[]): string {
  return fields
    .map((field) => {
      const key = findFieldKey(row, field);
      return `${field}=${key === null ? "?" : String(row[key])}`;
    })
    .join(", ");
}

function compareRow(
  truthRow: Record<string, unknown>,
  agentRow: Record<string, unknown>,
  fields: string[],
  tolerance: number,
): string[] {
  const failures: string[] = [];

  for (const field of fields) {
    const truthKey = findFieldKey(truthRow, field);
    const agentKey = findFieldKey(agentRow, field);

    if (truthKey === null) {
      failures.push(`Ground-truth missing field "${field}"`);
      continue;
    }
    if (agentKey === null) {
      failures.push(
        `Agent result missing field "${field}" (has: ${Object.keys(agentRow).join(", ")})`,
      );
      continue;
    }

    const truthVal = truthRow[truthKey];
    const agentVal = agentRow[agentKey];

    const truthNum = toNumber(truthVal);
    const agentNum = toNumber(agentVal);

    if (truthNum !== null && agentNum !== null) {
      if (Math.abs(truthNum - agentNum) > tolerance) {
        failures.push(
          `${field}: expected ${truthNum} got ${agentNum} (tolerance ±${tolerance})`,
        );
      }
    } else if (normalise(truthVal) !== normalise(agentVal)) {
      failures.push(`${field}: expected "${String(truthVal)}" got "${String(agentVal)}"`);
    }
  }

  return failures;
}

/** Case-insensitive, trimmed string form for non-numeric comparison. */
function normalise(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.toLowerCase().trim();
  if (typeof v === "number" || typeof v === "boolean") {
    return String(v).toLowerCase().trim();
  }
  return JSON.stringify(v).toLowerCase().trim();
}

// ---------------------------------------------------------------------------
// assumptions_present
// ---------------------------------------------------------------------------

function gradeAssumptionsPresent(
  response: QueryResponse,
  minCount: number,
): GradeResult {
  const n = response.assumptions.length;
  if (n >= minCount) {
    return {
      status: "pass",
      details: `${n} assumption(s) surfaced (required ≥${minCount})`,
    };
  }
  return {
    status: "fail",
    details: `Only ${n} assumption(s) surfaced (required ≥${minCount})`,
  };
}

// ---------------------------------------------------------------------------
// compound
// ---------------------------------------------------------------------------

function gradeCompound(
  checks: Validation[],
  response: QueryResponse,
  spotCheckRows: Map<string, Record<string, unknown>[]>,
): GradeResult {
  const results = checks.map((check) =>
    gradeValidation(check, response, spotCheckRows),
  );

  const failures = results.filter((r) => r.status !== "pass");
  if (failures.length === 0) {
    return {
      status: "pass",
      details: results.map((r) => r.details).join(" | "),
    };
  }

  // If any sub-check is an error, the compound result is an error
  const hasError = failures.some((r) => r.status === "error");
  return {
    status: hasError ? "error" : "fail",
    details: failures.map((r) => r.details).join(" | "),
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Find a key in a row using a multi-strategy lookup:
 *   1. Exact case-insensitive match (e.g. "estimate" → "estimate")
 *   2. Key contains the field name (e.g. "estimate" matches "total_population"
 *      only if field="total_population", but also matches aliases like
 *      "median_household_income" when field="estimate" via strategy 3)
 *   3. Field name "estimate" falls back to the first numeric column in the row
 *      — handles the common case where the agent aliases e.estimate to a
 *      descriptive name (e.g. "median_age", "total_population").
 *
 * Returns the matched key, or null if no strategy succeeds.
 */
function findFieldKey(
  row: Record<string, unknown>,
  field: string,
): string | null {
  const lower = field.toLowerCase();
  const keys = Object.keys(row);

  // Strategy 1: exact case-insensitive match
  for (const key of keys) {
    if (key.toLowerCase() === lower) return key;
  }

  // Strategy 2: key contains the field name as a substring
  for (const key of keys) {
    if (key.toLowerCase().includes(lower)) return key;
  }

  // Strategy 3: if looking for "estimate", fall back to the first numeric column
  if (lower === "estimate") {
    for (const key of keys) {
      if (toNumber(row[key]) !== null) return key;
    }
  }

  return null;
}

/** Convert a value to number, returning null if not numeric. */
function toNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const n = Number(value);
    return isNaN(n) ? null : n;
  }
  return null;
}

/** Normalise SQL whitespace for use as a Map key. */
export function normalizeSql(sql: string): string {
  return sql.replace(/\s+/g, " ").trim();
}

/** Extract all spot-check SQL strings from a validation spec (recursively). */
export function collectSpotCheckSqls(validation: Validation): string[] {
  if (validation.type === "spot_check") {
    return [normalizeSql(validation.sql)];
  }
  if (validation.type === "compound") {
    return validation.checks.flatMap(collectSpotCheckSqls);
  }
  return [];
}
