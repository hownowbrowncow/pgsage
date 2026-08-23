/**
 * Transform — maps raw QueryResult data into structured viz props.
 *
 * Uses the displayHint from the planner to determine which viz component
 * to render, then extracts the relevant fields/values via heuristics.
 * Falls back to "table" when the data shape doesn't match the hint.
 */

import type { QueryResult } from "@/types/query";

// ---------------------------------------------------------------------------
// Viz data types
// ---------------------------------------------------------------------------

export interface BigNumberData {
  kind: "big";
  value: string;
  moe: string | null;
  label: string;
}

export interface StatRowData {
  kind: "statrow";
  stats: { value: string; label: string }[];
}

export interface BarDatum {
  label: string;
  value: number;
  formatted: string;
  pct: number; // 0–100 relative to max
}

export interface BarData {
  kind: "bar";
  bars: BarDatum[];
  moreCount: number; // 0 if all rows shown
}

export interface GroupedBarDatum {
  label: string;
  v1: number;
  v2: number;
  f1: string;
  f2: string;
  pct1: number;
  pct2: number;
}

export interface GroupedBarData {
  kind: "grouped";
  series1: string;
  series2: string;
  groups: GroupedBarDatum[];
}

export interface TableData {
  kind: "table";
}

export type VizData =
  | BigNumberData
  | StatRowData
  | BarData
  | GroupedBarData
  | TableData;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const MAX_BARS = 10;

/** Format a numeric value with commas and optional currency/percentage. */
function formatValue(val: number, field: string): string {
  const lower = field.toLowerCase();
  const isCurrency =
    lower.includes("income") ||
    lower.includes("rent") ||
    lower.includes("value") ||
    lower.includes("earning") ||
    lower.includes("cost") ||
    lower === "estimate"; // Census estimate field — often dollar amounts

  const isPercent =
    lower.includes("pct") ||
    lower.includes("percent") ||
    lower.includes("rate");

  if (isPercent) {
    return `${val.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
  }
  if (isCurrency && val >= 100) {
    // Only format as currency if it looks like a dollar amount (>= $100)
    return `$${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }
  return val.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** Safely extract a number from a row cell. */
function toNum(val: unknown): number | null {
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Safely stringify a DB cell value. */
export function primitiveString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean" || typeof val === "bigint") {
    return String(val);
  }
  return JSON.stringify(val);
}

/**
 * Find the first field whose sample values are mostly text (not numeric).
 * Used to identify label columns.
 */
function findLabelField(
  fields: string[],
  rows: Record<string, unknown>[],
): string | null {
  for (const f of fields) {
    const lower = f.toLowerCase();
    if (
      lower.includes("name") ||
      lower.includes("label") ||
      lower.includes("geo") ||
      lower.includes("state") ||
      lower.includes("county") ||
      lower.includes("tract")
    ) {
      return f;
    }
  }
  // Fallback: first field where majority of values are non-numeric strings
  for (const f of fields) {
    const sample = rows.slice(0, 5);
    const textCount = sample.filter(
      (r) => typeof r[f] === "string" && toNum(r[f]) === null,
    ).length;
    if (textCount > sample.length / 2) return f;
  }
  return null;
}

/**
 * Find numeric fields, excluding known label/text fields.
 */
function findNumericFields(
  fields: string[],
  rows: Record<string, unknown>[],
  excludeFields: Set<string>,
): string[] {
  return fields.filter((f) => {
    if (excludeFields.has(f)) return false;
    // Check if majority of values are numeric
    const sample = rows.slice(0, 5);
    const numCount = sample.filter((r) => toNum(r[f]) !== null).length;
    return numCount > sample.length / 2;
  });
}

// ---------------------------------------------------------------------------
// Main transform
// ---------------------------------------------------------------------------

export function transformResult(result: QueryResult): VizData {
  const { displayHint, rows, fields } = result;

  // No rows → always table (nothing to visualize)
  if (rows.length === 0) return { kind: "table" };

  switch (displayHint) {
    case "big":
      return transformBig(rows, fields);
    case "statrow":
      return transformStatRow(rows, fields);
    case "bar":
      return transformBar(rows, fields);
    case "grouped":
      return transformGrouped(rows, fields);
    default:
      return { kind: "table" };
  }
}

function transformBig(
  rows: Record<string, unknown>[],
  fields: string[],
): BigNumberData | TableData {
  const row = rows[0];
  if (!row) return { kind: "table" };

  // Find the primary value field
  const labelField = findLabelField(fields, rows);
  const excludeSet = new Set(labelField ? [labelField] : []);
  const numFields = findNumericFields(fields, rows, excludeSet);

  // Find MOE field
  const moeField = fields.find((f) => {
    const lower = f.toLowerCase();
    return lower.includes("margin") || lower === "moe" || lower === "margin_error";
  });

  // Primary value: first numeric field that's not MOE
  const valueField = numFields.find((f) => f !== moeField);
  if (!valueField) return { kind: "table" };

  const rawVal = toNum(row[valueField]);
  if (rawVal === null) return { kind: "table" };

  const moeVal = moeField ? toNum(row[moeField]) : null;

  // Build label from label field value or field name
  const labelParts: string[] = [];
  if (labelField && row[labelField]) {
    labelParts.push(primitiveString(row[labelField]));
  }
  // Add geography context from other text fields
  for (const f of fields) {
    if (f === labelField || f === valueField || f === moeField) continue;
    const val = row[f];
    if (typeof val === "string" && val.length > 0) {
      labelParts.push(val);
    }
  }

  return {
    kind: "big",
    value: formatValue(rawVal, valueField),
    moe: moeVal !== null ? `\u00b1${formatValue(Math.abs(moeVal), valueField)}` : null,
    label: labelParts.join(" \u2014 ") || valueField,
  };
}

function transformStatRow(
  rows: Record<string, unknown>[],
  fields: string[],
): StatRowData | TableData {
  const row = rows[0];
  if (!row) return { kind: "table" };

  const labelField = findLabelField(fields, rows);
  const excludeSet = new Set(labelField ? [labelField] : []);
  const numFields = findNumericFields(fields, rows, excludeSet);

  if (numFields.length < 2) return { kind: "table" };

  const stats = numFields.slice(0, 4).map((f) => {
    const rawVal = toNum(row[f]) ?? 0;
    return {
      value: formatValue(rawVal, f),
      label: f.replace(/_/g, " "),
    };
  });

  return { kind: "statrow", stats };
}

function transformBar(
  rows: Record<string, unknown>[],
  fields: string[],
): BarData | TableData {
  const labelField = findLabelField(fields, rows);
  if (!labelField) return { kind: "table" };

  const excludeSet = new Set([labelField]);
  const numFields = findNumericFields(fields, rows, excludeSet);
  const valueField = numFields[0];
  if (!valueField) return { kind: "table" };

  const allValues = rows.map((r) => ({
    label: primitiveString(r[labelField]),
    value: toNum(r[valueField]) ?? 0,
  }));

  const maxVal = Math.max(...allValues.map((v) => Math.abs(v.value)), 1);
  const capped = allValues.slice(0, MAX_BARS);

  const bars: BarDatum[] = capped.map((v) => ({
    label: v.label,
    value: v.value,
    formatted: formatValue(v.value, valueField),
    pct: (Math.abs(v.value) / maxVal) * 100,
  }));

  return {
    kind: "bar",
    bars,
    moreCount: Math.max(0, allValues.length - MAX_BARS),
  };
}

function transformGrouped(
  rows: Record<string, unknown>[],
  fields: string[],
): GroupedBarData | TableData {
  const labelField = findLabelField(fields, rows);
  if (!labelField) return { kind: "table" };

  const excludeSet = new Set([labelField]);
  const numFields = findNumericFields(fields, rows, excludeSet);

  if (numFields.length < 2) return { kind: "table" };

  const f1 = numFields[0]!;
  const f2 = numFields[1]!;

  const allGroups = rows.map((r) => ({
    label: primitiveString(r[labelField]),
    v1: toNum(r[f1]) ?? 0,
    v2: toNum(r[f2]) ?? 0,
  }));

  const maxVal = Math.max(
    ...allGroups.flatMap((g) => [Math.abs(g.v1), Math.abs(g.v2)]),
    1,
  );

  const capped = allGroups.slice(0, MAX_BARS);

  const groups: GroupedBarDatum[] = capped.map((g) => ({
    label: g.label,
    v1: g.v1,
    v2: g.v2,
    f1: formatValue(g.v1, f1),
    f2: formatValue(g.v2, f2),
    pct1: (Math.abs(g.v1) / maxVal) * 100,
    pct2: (Math.abs(g.v2) / maxVal) * 100,
  }));

  return {
    kind: "grouped",
    series1: f1.replace(/_/g, " "),
    series2: f2.replace(/_/g, " "),
    groups,
  };
}
