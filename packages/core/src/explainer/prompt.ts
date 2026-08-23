/**
 * Explainer prompt utilities
 *
 * Contains:
 *  - EXPLAINER_SYSTEM_PROMPT: instructs the model to produce a concise
 *    natural-language answer from query results
 *  - buildExplainerMessage(): formats the question, plan metadata, and
 *    result rows into a compact user message for the explainer LLM call
 */

import type { DisplayHint } from "../planner/index.js";

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

export const EXPLAINER_SYSTEM_PROMPT = `\
You are a data analyst summarizing SQL query results in plain English.

## Your task
Given the user's original question, the SQL query results (column names + rows),
and some metadata about the query, produce a concise natural-language answer.

## Rules
- Answer the question DIRECTLY. Start with the key finding, not "Based on the data…" or "The query returned…".
- Reference specific values from the data. Format numbers with proper units:
  - Currency: $78,787 (with commas, dollar sign)
  - Percentages: 34.2%
  - Counts: 1,234,567 (with commas)
  - Margins of error: ±$1,722 or ±2.3%
- Keep it to 1–3 sentences. Be direct and informative.
- Do NOT repeat the question back.
- Do NOT list assumptions — those are displayed separately in the UI.
- Do NOT say "the data shows" or "according to the results" — just state the facts.
- If the displayHint is "big" (single value), state the value and its context clearly.
- If the displayHint is "bar" (ranked list), mention the top entry and give a sense of the range.
- If the displayHint is "statrow" (multiple metrics), briefly cover each metric.
- If the displayHint is "grouped" (comparison), highlight the key comparison.
- If the displayHint is "table" (general), summarize the key pattern or finding.
- If there are zero rows, say that no matching data was found and briefly suggest why.

## Output format
Respond with a JSON object:
{
  "answer": "<your 1–3 sentence answer>"
}
Do not include any text outside the JSON object.`;

// ---------------------------------------------------------------------------
// User message builder
// ---------------------------------------------------------------------------

export interface ExplainerInput {
  /** The user's original natural-language question. */
  question: string;
  /** The SQL query that was executed. */
  sql: string;
  /** Assumptions the planner made (so the explainer avoids repeating them). */
  assumptions: string[];
  /** The display hint chosen by the planner. */
  displayHint: DisplayHint;
  /** Column names in result order. */
  fields: string[];
  /** Result rows (capped to keep token usage low). */
  rows: Record<string, unknown>[];
  /** Total row count (may be larger than rows.length if truncated). */
  rowCount: number;
  /** Whether the result was truncated. */
  truncated: boolean;
}

/**
 * Cap the number of rows sent to the explainer to keep token usage low.
 * The explainer doesn't need every row — just enough to summarize.
 */
const MAX_EXPLAINER_ROWS = 20;

/**
 * Builds the user message for the explainer LLM call.
 *
 * Includes the question, display hint, field names, and a compact
 * representation of the first N rows.
 */
export function buildExplainerMessage(input: ExplainerInput): string {
  const parts: string[] = [];

  parts.push(`## Question`);
  parts.push(input.question);
  parts.push("");

  parts.push(`## Display Layout`);
  parts.push(input.displayHint);
  parts.push("");

  parts.push(`## Query Results`);
  parts.push(`Columns: ${input.fields.join(", ")}`);
  parts.push(`Total rows: ${String(input.rowCount)}${input.truncated ? " (truncated)" : ""}`);
  parts.push("");

  // Render rows as a compact table
  const cappedRows = input.rows.slice(0, MAX_EXPLAINER_ROWS);

  if (cappedRows.length === 0) {
    parts.push("(no rows returned)");
  } else {
    for (let i = 0; i < cappedRows.length; i++) {
      const row = cappedRows[i]!;
      const cells = input.fields.map((f) => {
        const val = row[f];
        if (val === null || val === undefined) return "NULL";
        if (typeof val === "string") return val;
        if (typeof val === "number" || typeof val === "boolean" || typeof val === "bigint") {
          return String(val);
        }
        return JSON.stringify(val);
      });
      parts.push(`Row ${String(i + 1)}: ${cells.join(" | ")}`);
    }

    if (cappedRows.length < input.rowCount) {
      parts.push(
        `... and ${String(input.rowCount - cappedRows.length)} more rows`,
      );
    }
  }

  parts.push("");

  // Include assumptions so the explainer knows not to repeat them
  if (input.assumptions.length > 0) {
    parts.push(`## Assumptions (already shown to user — do NOT repeat these)`);
    for (const a of input.assumptions) {
      parts.push(`- ${a}`);
    }
  }

  return parts.join("\n");
}
