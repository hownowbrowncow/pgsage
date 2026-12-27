export const demoQuestion =
  "What county in Connecticut has the highest median household income?";

export const demoAnswer =
  "Fairfield County has the highest median household income in Connecticut at $115,000 (±$2,100), well above the state average of $83,700.";

export const demoChunks = [
  {
    objectType: "table" as const,
    objectRef: "public.estimates",
    content:
      "TABLE public.estimates — ~808K rows. Stores ACS numeric estimates and margin-of-error values. Columns: geo_id text FK, variable_code text FK, estimate numeric, margin_error numeric.",
    score: 0.94,
  },
  {
    objectType: "column" as const,
    objectRef: "public.variables.variable_code",
    content:
      "COLUMN variable_code — Primary key of public.variables. ACS variable identifier, e.g. B19013_001E (Median Household Income in Past 12 Months).",
    score: 0.91,
  },
  {
    objectType: "table" as const,
    objectRef: "public.geography",
    content:
      "TABLE public.geography — 3,274 rows. FIPS-based geographic entities. Columns: geo_id text PK, state_name text, county_name text, level text ('state'|'county').",
    score: 0.88,
  },
  {
    objectType: "column" as const,
    objectRef: "public.estimates.estimate",
    content:
      "COLUMN estimate numeric — The ACS point estimate for a variable in a geography. Paired with margin_error. Join to geography and variables for context.",
    score: 0.85,
  },
];

export const demoSql = `SELECT
  g.county_name,
  e.estimate,
  e.margin_error
FROM public.estimates e
JOIN public.geography g
  ON g.geo_id = e.geo_id
JOIN public.variables v
  ON v.variable_code = e.variable_code
WHERE v.variable_code = 'B19013_001E'
  AND g.state_name = 'Connecticut'
  AND g.level = 'county'
ORDER BY e.estimate DESC
LIMIT 10;`;

export const demoAssumptions = [
  "Using variable_code B19013_001E (Median Household Income in Past 12 Months)",
  "Filtering to county-level geographies within Connecticut",
  "Ordered by estimate descending to surface the highest value first",
];

export const demoValidation = {
  astValid: true,
  statementType: "SELECT",
  cost: 234.56,
  costLimit: 1_000_000,
  estimatedRows: 8,
  rowLimit: 500_000,
  executionMs: 12,
};

export const demoCorrectionAttempt = {
  badSql: `SELECT county_name, income
FROM public.geography
WHERE state_name = 'Connecticut'
ORDER BY income DESC
LIMIT 1;`,
  error: 'column "income" does not exist — public.geography has no income column',
  fixedSql: demoSql,
};

export const demoRows = [
  { county_name: "Fairfield County", estimate: 115000, margin_error: 2100 },
  { county_name: "Middlesex County", estimate: 98200, margin_error: 3400 },
  { county_name: "Tolland County", estimate: 91500, margin_error: 2800 },
  { county_name: "Hartford County", estimate: 83700, margin_error: 1900 },
  { county_name: "New Haven County", estimate: 74300, margin_error: 2200 },
  { county_name: "Litchfield County", estimate: 72100, margin_error: 4100 },
  { county_name: "New London County", estimate: 68900, margin_error: 3300 },
  { county_name: "Windham County", estimate: 58400, margin_error: 3700 },
];
