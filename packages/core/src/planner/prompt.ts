/**
 * Planner prompt utilities
 *
 * Contains:
 *  - SYSTEM_PROMPT: the base system prompt for the SQL planner
 *  - FEW_SHOT_EXAMPLES: representative Q→SQL pairs for the Census schema
 *  - formatSchemaContext(): converts RetrievedSchemaChunk[] into a compact,
 *    LLM-readable schema block
 */

import type { RetrievedSchemaChunk } from "../retriever/index.js";

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

export const SYSTEM_PROMPT = `\
You are an expert PostgreSQL query writer for a schema-aware SQL agent.

## Your task
Given a natural-language question and the relevant schema context, produce:
1. A single, valid PostgreSQL SELECT query that answers the question.
2. A list of assumptions you made about any ambiguous terms or requirements.

## Rules
- Output ONLY a SELECT statement. Never produce INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, CREATE, GRANT, REVOKE, COPY, or any other non-SELECT statement.
- Never produce multiple statements separated by semicolons.
- Never use EXECUTE, PERFORM, or dynamic SQL.
- Always use schema-qualified table names (e.g. public.geography, not just geography).
- Prefer explicit column names over SELECT *.
- Add a LIMIT clause if the question asks for top-N results; default to LIMIT 100 if a row cap is not otherwise specified and the query could return unbounded rows.
- Use standard PostgreSQL functions only. Do not use vendor extensions.
- If you cannot produce a valid SELECT query from the given context, return an empty string for sql and explain the issue in assumptions.

## Assumption surfacing
For every ambiguous term, geographic scope decision, join assumption, or data interpretation, add a plain-English sentence to the assumptions list. Examples:
- "Interpreting 'large counties' as counties with an estimated population > 100,000."
- "Using the most recent ACS 5-year estimate (2023 vintage)."
- "Joining estimates to geography on geo_id to resolve county names."

## Output format
Respond with a JSON object matching this exact shape:
{
  "sql": "<your SELECT query or empty string>",
  "assumptions": ["<assumption 1>", "<assumption 2>"]
}
Do not include any text outside the JSON object.`;

// ---------------------------------------------------------------------------
// Few-shot examples
// ---------------------------------------------------------------------------

export interface FewShotExample {
  question: string;
  schemaContext: string;
  result: { sql: string; assumptions: string[] };
}

export const DEFAULT_FEW_SHOT_EXAMPLES: FewShotExample[] = [
  {
    question: "What is the median household income in Providence County, Rhode Island?",
    schemaContext: `TABLE public.geography
  geo_id text PK — FIPS-based composite id (e.g. "04000US44007")
  state_fips text NOT NULL — two-digit state FIPS code
  county_fips text — three-digit county FIPS code
  state_name text NOT NULL — full state name (e.g. "Rhode Island")
  county_name text — full county name (e.g. "Providence County")
  level text NOT NULL — "state" or "county"

TABLE public.variables
  variable_code text PK — ACS variable code (e.g. "B19013_001E")
  label text NOT NULL — human-readable label (e.g. "Median household income in the past 12 months")
  concept text — broader concept grouping
  category text — income | housing | employment | demographics

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric — the estimated value
  margin_error numeric — margin of error
  PK (geo_id, variable_code)`,
    result: {
      sql: `SELECT
  g.county_name,
  g.state_name,
  v.label,
  e.estimate,
  e.margin_error
FROM public.estimates e
JOIN public.geography g ON g.geo_id = e.geo_id
JOIN public.variables v ON v.variable_code = e.variable_code
WHERE g.county_name = 'Providence County'
  AND g.state_name = 'Rhode Island'
  AND g.level = 'county'
  AND v.category = 'income'
  AND v.label ILIKE '%median household income%'
LIMIT 10;`,
      assumptions: [
        "Filtering to Providence County, Rhode Island by matching county_name and state_name exactly.",
        "Selecting the variable whose label contains 'median household income' in the income category (typically B19013_001E).",
        "Using the estimate column as the reported value and margin_error as the margin of error.",
      ],
    },
  },
  {
    question: "Show me the top 10 counties by unemployment rate.",
    schemaContext: `TABLE public.geography
  geo_id text PK
  county_name text
  state_name text
  level text — "state" or "county"

TABLE public.variables
  variable_code text PK
  label text NOT NULL
  category text — income | housing | employment | demographics

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric`,
    result: {
      sql: `SELECT
  g.county_name,
  g.state_name,
  e.estimate AS unemployment_rate
FROM public.estimates e
JOIN public.geography g ON g.geo_id = e.geo_id
JOIN public.variables v ON v.variable_code = e.variable_code
WHERE g.level = 'county'
  AND v.category = 'employment'
  AND v.label ILIKE '%unemployment rate%'
ORDER BY e.estimate DESC
LIMIT 10;`,
      assumptions: [
        "Interpreting 'unemployment rate' as the ACS variable whose label contains 'unemployment rate' in the employment category.",
        "Filtering to county-level geographies only (level = 'county').",
        "Ordering by estimate descending to surface the highest unemployment rates first.",
        "Returning the top 10 counties by that measure.",
      ],
    },
  },
  {
    question:
      "Which counties have a median household income above $80,000 but a homeownership rate below 60%?",
    schemaContext: `TABLE public.geography
  geo_id text PK
  county_name text
  state_name text
  level text

TABLE public.variables
  variable_code text PK
  label text NOT NULL
  category text

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric`,
    result: {
      sql: `SELECT
  g.county_name,
  g.state_name,
  income_e.estimate AS median_household_income,
  owner_e.estimate AS homeownership_rate
FROM public.geography g
JOIN public.estimates income_e ON income_e.geo_id = g.geo_id
JOIN public.variables income_v ON income_v.variable_code = income_e.variable_code
JOIN public.estimates owner_e ON owner_e.geo_id = g.geo_id
JOIN public.variables owner_v ON owner_v.variable_code = owner_e.variable_code
WHERE g.level = 'county'
  AND income_v.category = 'income'
  AND income_v.label ILIKE '%median household income%'
  AND income_e.estimate > 80000
  AND owner_v.category = 'housing'
  AND owner_v.label ILIKE '%owner-occupied%'
  AND owner_e.estimate < 60
ORDER BY income_e.estimate DESC
LIMIT 100;`,
      assumptions: [
        "Interpreting 'median household income above $80,000' using the ACS variable whose label contains 'median household income' in the income category.",
        "Interpreting 'homeownership rate below 60%' as the owner-occupied housing percentage variable in the housing category, with estimate < 60 (percentage points).",
        "Joining estimates twice — once for income and once for homeownership — on the same geo_id.",
        "Filtering to county-level geographies only.",
        "Ordering by median income descending; capping at 100 rows.",
      ],
    },
  },
];

// ---------------------------------------------------------------------------
// Schema context formatter
// ---------------------------------------------------------------------------

/**
 * Converts an array of RetrievedSchemaChunk into a compact, LLM-readable
 * schema context block.  Table-level chunks are listed first, followed by
 * column chunks grouped under their parent table.
 */
export function formatSchemaContext(chunks: RetrievedSchemaChunk[]): string {
  if (chunks.length === 0) {
    return "(no schema context retrieved)";
  }

  const tableChunks = chunks.filter((c) => c.objectType === "table");
  const columnChunks = chunks.filter((c) => c.objectType === "column");

  const lines: string[] = [];

  // Group column chunks by their parent table reference
  const columnsByTable = new Map<string, RetrievedSchemaChunk[]>();
  for (const col of columnChunks) {
    // objectRef for columns: "{schema}.{table}.{column}"
    const parts = col.objectRef.split(".");
    const tableRef = parts.slice(0, 2).join(".");
    const existing = columnsByTable.get(tableRef) ?? [];
    existing.push(col);
    columnsByTable.set(tableRef, existing);
  }

  // Build output: tables with their columns interleaved
  const renderedTables = new Set<string>();

  for (const tableChunk of tableChunks) {
    lines.push(tableChunk.content);
    renderedTables.add(tableChunk.objectRef);

    const cols = columnsByTable.get(tableChunk.objectRef) ?? [];
    for (const col of cols) {
      // Indent column details under the table
      const indented = col.content
        .split("\n")
        .map((l) => `  ${l}`)
        .join("\n");
      lines.push(indented);
    }

    lines.push(""); // blank line between tables
  }

  // Any column chunks whose parent table wasn't retrieved as a table chunk
  for (const [tableRef, cols] of columnsByTable.entries()) {
    if (renderedTables.has(tableRef)) continue;
    lines.push(`TABLE ${tableRef} (partial — columns only):`);
    for (const col of cols) {
      const indented = col.content
        .split("\n")
        .map((l) => `  ${l}`)
        .join("\n");
      lines.push(indented);
    }
    lines.push("");
  }

  // If only column chunks exist and no table chunks, handle gracefully above
  if (tableChunks.length === 0 && columnChunks.length === 0) {
    return chunks.map((c) => c.content).join("\n\n");
  }

  return lines.join("\n").trimEnd();
}

// ---------------------------------------------------------------------------
// User message builder
// ---------------------------------------------------------------------------

/**
 * Builds the full user message to send to the planning agent.
 * Includes the schema context, optional few-shot examples, optional prior
 * failed attempts (errorContext), and the question.
 */
export function buildUserMessage(
  question: string,
  context: RetrievedSchemaChunk[],
  examples: FewShotExample[],
  errorContext?: { sql: string; error: string }[],
): string {
  const parts: string[] = [];

  // Schema context section
  parts.push("## Relevant Schema Context");
  parts.push(formatSchemaContext(context));
  parts.push("");

  // Few-shot examples section
  if (examples.length > 0) {
    parts.push("## Examples");
    for (const ex of examples) {
      parts.push(`### Question: ${ex.question}`);
      parts.push("Schema context:");
      parts.push("```");
      parts.push(ex.schemaContext);
      parts.push("```");
      parts.push("Response:");
      parts.push("```json");
      parts.push(JSON.stringify(ex.result, null, 2));
      parts.push("```");
      parts.push("");
    }
  }

  // Prior failed attempts (correction context)
  if (errorContext && errorContext.length > 0) {
    parts.push("## Prior Attempts (Failed)");
    parts.push(
      "The following SQL queries were generated previously but failed. " +
        "Study the errors and produce a corrected query that avoids these mistakes.",
    );
    parts.push("");
    for (let i = 0; i < errorContext.length; i++) {
      const attempt = errorContext[i]!;
      parts.push(`### Attempt ${i + 1}`);
      parts.push("SQL:");
      parts.push("```sql");
      parts.push(attempt.sql);
      parts.push("```");
      parts.push(`Error: ${attempt.error}`);
      parts.push("");
    }
  }

  // The actual question
  parts.push("## Question");
  parts.push(question);

  return parts.join("\n");
}
