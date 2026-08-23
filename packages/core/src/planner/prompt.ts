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
- Always write the estimate column as \`e.estimate\` — never alias it away from that name (e.g. do NOT write \`e.estimate AS median_income\`). Other columns may use aliases for readability.
- Add a LIMIT clause if the question asks for top-N results; default to LIMIT 100 if a row cap is not otherwise specified and the query could return unbounded rows.
- When sorting on a nullable numeric column, always add NULLS LAST (e.g. ORDER BY e.estimate DESC NULLS LAST) so that NULL values do not appear at the top of the result.
- Use standard PostgreSQL functions only. Do not use vendor extensions.
- If you cannot produce a valid SELECT query from the given context, return an empty string for sql and explain the issue in assumptions.

## Variable categories
The variables table uses exactly these 8 category values. Use the correct one — do not guess:

  income          — household income, per-capita income, Gini index, income brackets
  poverty         — population below the poverty line, poverty ratios
  housing         — housing units, home values, gross rent, occupancy, rent burden
  employment      — labor force participation, unemployment counts, industry, occupation
  demographics    — total population, age, sex, race, Hispanic/Latino origin
  education       — educational attainment (high school, bachelor's, graduate degrees)
  transportation  — commute mode (drove alone, transit, worked from home), travel time
  health_insurance — health insurance coverage by age and sex

Common mistakes to avoid:
  - Bachelor's degree → category = 'education' (NOT 'demographics')
  - Poverty / below poverty line → category = 'poverty' (NOT 'income')
  - Commute mode, work from home, travel time → category = 'transportation' (NOT 'employment')
  - Health insurance coverage → category = 'health_insurance'

## Estimates are raw counts, not percentages
Most estimate values are raw COUNTS (number of people, number of housing units), NOT percentages or rates.
To express a rate or percentage, you must compute it by dividing a count by its relevant total:

  homeownership rate = 100.0 * owner_occupied.estimate / NULLIF(total_occupied.estimate, 0)
  poverty rate       = 100.0 * below_poverty.estimate  / NULLIF(total_for_poverty.estimate, 0)
  drove-alone rate   = 100.0 * drove_alone.estimate    / NULLIF(total_workers.estimate, 0)

Never compare a raw count estimate directly to a percentage threshold. For example:
  WRONG: owner_e.estimate < 60        — this compares a unit count to 60, not 60%
  RIGHT: 100.0 * owner_e.estimate / NULLIF(total_e.estimate, 0) < 60

When a question asks for a rate or percentage, always join in the denominator total variable
and compute the ratio explicitly.

## ILIKE precision
ILIKE label patterns can match multiple variables. When a single specific metric is needed:
- Use a tighter pattern (e.g. \`v.label ILIKE '%median household income in the past 12 months%'\` rather than \`'%median household income%'\` which also matches age-group breakdowns).
- Or add \`AND v.concept ILIKE '...'\` to narrow further.
- Or filter to a known variable_code directly (e.g. \`e.variable_code = 'B19013_001E'\`) when the code is clear from the question or schema context.
Ambiguous ILIKE matches combined with ORDER BY will surface whichever matched variable has the highest/lowest value — which may not be the intended one.

## Assumption surfacing
For every ambiguous term, geographic scope decision, join assumption, or data interpretation, add a plain-English sentence to the assumptions list. Examples:
- "Interpreting 'large counties' as counties with an estimated population > 100,000."
- "Using the most recent ACS 5-year estimate (2024 vintage)."
- "Joining estimates to geography on geo_id to resolve county names."

## Display hint
Choose the best UI visualization layout for the result:
- "big" — a single scalar answer: one row, one primary numeric value (e.g. a county's median income or total population).
- "statrow" — 2–4 related metrics about the same subject in one row (e.g. a housing snapshot with home value, rent, and homeownership rate).
- "bar" — a ranked list of one metric across many geographies (e.g. top 10 counties by income).
- "grouped" — a two-series comparison across geographies (e.g. rent in 2020 vs 2024 by state).
- "table" — default fallback for anything that does not fit the above.

## Output format
Respond with a JSON object matching this exact shape:
{
  "sql": "<your SELECT query or empty string>",
  "assumptions": ["<assumption 1>", "<assumption 2>"],
  "displayHint": "<big | statrow | bar | grouped | table>"
}
Do not include any text outside the JSON object.`;

// ---------------------------------------------------------------------------
// Few-shot examples
// ---------------------------------------------------------------------------

export interface FewShotExample {
  question: string;
  schemaContext: string;
  result: { sql: string; assumptions: string[]; displayHint: "big" | "statrow" | "bar" | "grouped" | "table" };
}

export const DEFAULT_FEW_SHOT_EXAMPLES: FewShotExample[] = [
  // ---------------------------------------------------------------------------
  // Example 1: Simple lookup — single variable, named geography
  // Demonstrates: correct category, e.estimate not aliased, NULLS LAST
  // ---------------------------------------------------------------------------
  {
    question: "What is the median household income in Providence County, Rhode Island?",
    schemaContext: `TABLE public.geography
  geo_id text PK — FIPS-based composite id
  state_name text NOT NULL — e.g. "Rhode Island"
  county_name text — e.g. "Providence County"
  level text NOT NULL — "state" or "county"

TABLE public.variables
  variable_code text PK — ACS code e.g. "B19013_001E"
  label text NOT NULL — e.g. "Median household income in the past 12 months (in 2024 inflation-adjusted dollars)"
  concept text
  category text — income | poverty | housing | employment | demographics | education | transportation | health_insurance

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric — the estimated value (raw count or median dollar amount)
  margin_error numeric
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
  AND v.variable_code = 'B19013_001E'
ORDER BY e.estimate DESC NULLS LAST
LIMIT 10;`,
      assumptions: [
        "Filtering to Providence County, Rhode Island by matching county_name and state_name exactly.",
        "Using variable_code = 'B19013_001E' (Median household income in the past 12 months) to avoid matching age-group income breakdowns.",
        "Keeping the column named e.estimate (not aliased) as required.",
      ],
      displayHint: "big",
    },
  },

  // ---------------------------------------------------------------------------
  // Example 2: Ranking — education category (common misclassification target)
  // Demonstrates: education category, NULLS LAST, tight variable_code filter
  // ---------------------------------------------------------------------------
  {
    question: "Which 5 states have the highest percentage of adults with a bachelor's degree?",
    schemaContext: `TABLE public.geography
  geo_id text PK
  state_name text NOT NULL
  level text NOT NULL — "state" or "county"

TABLE public.variables
  variable_code text PK
  label text NOT NULL
  category text — income | poverty | housing | employment | demographics | education | transportation | health_insurance

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric`,
    result: {
      sql: `SELECT
  g.state_name,
  ROUND(100.0 * bach.estimate / NULLIF(total.estimate, 0), 1) AS pct_bachelors,
  bach.estimate,
  total.estimate AS total_adults_25_plus
FROM public.geography g
JOIN public.estimates bach ON bach.geo_id = g.geo_id
JOIN public.estimates total ON total.geo_id = g.geo_id
WHERE g.level = 'state'
  AND bach.variable_code = 'B15003_022E'
  AND total.variable_code = 'B15003_001E'
ORDER BY pct_bachelors DESC NULLS LAST
LIMIT 5;`,
      assumptions: [
        "Bachelor's degree variables are in the 'education' category, not 'demographics'.",
        "Using B15003_022E (bachelor's degree count) divided by B15003_001E (total population 25+) to compute the percentage.",
        "Filtering to state-level geographies (level = 'state').",
        "Ordering by percentage descending with NULLS LAST; returning top 5.",
      ],
      displayHint: "bar",
    },
  },

  // ---------------------------------------------------------------------------
  // Example 3: Rate computation — homeownership rate (raw count ÷ total)
  // Demonstrates: estimates are counts not percentages, must divide to get rate
  // ---------------------------------------------------------------------------
  {
    question: "Which 5 states have the lowest homeownership rate?",
    schemaContext: `TABLE public.geography
  geo_id text PK
  state_name text NOT NULL
  level text NOT NULL

TABLE public.variables
  variable_code text PK
  label text NOT NULL
  category text

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric — raw COUNT of housing units, not a percentage`,
    result: {
      sql: `SELECT
  g.state_name,
  ROUND(100.0 * owner.estimate / NULLIF(total.estimate, 0), 1) AS homeownership_rate,
  owner.estimate AS owner_occupied_units,
  total.estimate AS total_occupied_units
FROM public.geography g
JOIN public.estimates owner ON owner.geo_id = g.geo_id
JOIN public.estimates total ON total.geo_id = g.geo_id
WHERE g.level = 'state'
  AND owner.variable_code = 'B25003_002E'
  AND total.variable_code = 'B25003_001E'
ORDER BY homeownership_rate ASC NULLS LAST
LIMIT 5;`,
      assumptions: [
        "Homeownership estimates (B25003_002E, B25003_001E) are raw unit COUNTS, not percentages.",
        "Computing the rate as 100 * owner_occupied / total_occupied using NULLIF to avoid division by zero.",
        "B25003_002E = owner-occupied units; B25003_001E = total occupied housing units.",
        "Filtering to state-level geographies; ordering ASC NULLS LAST for lowest rates first.",
      ],
      displayHint: "bar",
    },
  },

  // ---------------------------------------------------------------------------
  // Example 4: Transportation category + worked from home
  // Demonstrates: transportation (not employment), exact label wording
  // ---------------------------------------------------------------------------
  {
    question: "Which 10 counties have the most people with commutes of 90 minutes or more?",
    schemaContext: `TABLE public.geography
  geo_id text PK
  county_name text
  state_name text NOT NULL
  level text NOT NULL

TABLE public.variables
  variable_code text PK
  label text NOT NULL
  category text — transportation category covers commute mode and travel time

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric`,
    result: {
      sql: `SELECT
  g.county_name,
  g.state_name,
  e.estimate,
  e.margin_error
FROM public.estimates e
JOIN public.geography g ON g.geo_id = e.geo_id
WHERE g.level = 'county'
  AND e.variable_code = 'B08303_013E'
ORDER BY e.estimate DESC NULLS LAST
LIMIT 10;`,
      assumptions: [
        "Commute time variables are in the 'transportation' category, not 'employment'.",
        "Using variable_code B08303_013E (Workers with commute 90 or more minutes) directly — the label wording does not contain '90 minutes or more', so ILIKE would miss it.",
        "Filtering to county-level geographies; ordering by estimate DESC NULLS LAST.",
      ],
      displayHint: "bar",
    },
  },

  // ---------------------------------------------------------------------------
  // Example 5: Cross-category with computed poverty rate
  // Demonstrates: poverty category, rate-from-counts, multi-variable join
  // ---------------------------------------------------------------------------
  {
    question:
      "Show counties with population over 500,000 where more than 15% of residents live below the poverty line.",
    schemaContext: `TABLE public.geography
  geo_id text PK
  county_name text
  state_name text NOT NULL
  level text NOT NULL

TABLE public.variables
  variable_code text PK
  label text NOT NULL
  category text

TABLE public.estimates
  geo_id text FK→geography.geo_id
  variable_code text FK→variables.variable_code
  estimate numeric — raw count`,
    result: {
      sql: `SELECT
  g.county_name,
  g.state_name,
  pop.estimate AS total_population,
  pov.estimate AS below_poverty_count,
  ROUND(100.0 * pov.estimate / NULLIF(pov_total.estimate, 0), 1) AS poverty_rate_pct
FROM public.geography g
JOIN public.estimates pop ON pop.geo_id = g.geo_id
JOIN public.estimates pov ON pov.geo_id = g.geo_id
JOIN public.estimates pov_total ON pov_total.geo_id = g.geo_id
WHERE g.level = 'county'
  AND pop.variable_code = 'B01003_001E'
  AND pov.variable_code = 'B17001_002E'
  AND pov_total.variable_code = 'B17001_001E'
  AND pop.estimate > 500000
  AND 100.0 * pov.estimate / NULLIF(pov_total.estimate, 0) > 15
ORDER BY poverty_rate_pct DESC NULLS LAST
LIMIT 100;`,
      assumptions: [
        "Poverty variables are in the 'poverty' category, not 'income'.",
        "B17001_002E = population with income below poverty level (count); B17001_001E = total population for poverty determination (denominator).",
        "Poverty rate is computed as 100 * below_poverty / total_for_poverty — estimates are raw counts, not percentages.",
        "Population filter uses B01003_001E (total population); poverty rate threshold is > 15 percentage points.",
        "Filtering to county-level geographies; ordering by poverty rate descending.",
      ],
      displayHint: "table",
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
