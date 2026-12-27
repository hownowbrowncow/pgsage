/**
 * The pgsage evaluation question set — 30 hand-crafted NL questions against
 * the Census ACS 2024 5-Year schema.
 *
 * Four categories (per the technical brief):
 *   - simple         (8)  Single-variable lookups for a named geography
 *   - ranking        (8)  Top-N / bottom-N ordering across geographies
 *   - cross_category (8)  Joins across two or more variable categories
 *   - ambiguous      (6)  Vague phrasing — validates assumption-surfacing behaviour
 *
 * Validation strategy (hybrid):
 *   - simple     → spot_check: run known-correct SQL, compare key field(s)
 *   - ranking    → compound: row_count (verify N rows returned) + spot_check
 *                  (verify all N results match ground truth, in order)
 *   - cross_category → compound: sql_executes + row_count (sanity range)
 *                      some also include a spot_check on a key value
 *   - ambiguous  → compound: sql_executes + assumptions_present
 *
 * Spot-check SQLs are written against the actual loaded data so they
 * survive data reloads and vintage changes without manual value updates.
 */

import type { EvalQuestion } from "./types.js";

export const EVAL_QUESTIONS: EvalQuestion[] = [
  // -------------------------------------------------------------------------
  // SIMPLE LOOKUPS (8)
  // -------------------------------------------------------------------------

  {
    id: "simple-01",
    question:
      "What is the median household income in Providence County, Rhode Island?",
    category: "simple",
    variableCategories: ["income"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.county_name = 'Providence County'
          AND g.state_name = 'Rhode Island'
          AND g.level = 'county'
          AND e.variable_code = 'B19013_001E'
      `,
      compareFields: ["estimate"],
      tolerance: 1000,
    },
  },

  {
    id: "simple-02",
    question: "What is the total population of California?",
    category: "simple",
    variableCategories: ["demographics"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.state_name = 'California'
          AND g.level = 'state'
          AND e.variable_code = 'B01003_001E'
      `,
      compareFields: ["estimate"],
      tolerance: 50000,
    },
  },

  {
    id: "simple-03",
    question:
      "What is the median home value in King County, Washington?",
    category: "simple",
    variableCategories: ["housing"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.county_name = 'King County'
          AND g.state_name = 'Washington'
          AND g.level = 'county'
          AND e.variable_code = 'B25077_001E'
      `,
      compareFields: ["estimate"],
      tolerance: 10000,
    },
  },

  {
    id: "simple-04",
    question:
      "How many housing units are there in Cook County, Illinois?",
    category: "simple",
    variableCategories: ["housing"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.county_name = 'Cook County'
          AND g.state_name = 'Illinois'
          AND g.level = 'county'
          AND e.variable_code = 'B25001_001E'
      `,
      compareFields: ["estimate"],
      tolerance: 5000,
    },
  },

  {
    id: "simple-05",
    question: "What is the median age in Texas?",
    category: "simple",
    variableCategories: ["demographics"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.state_name = 'Texas'
          AND g.level = 'state'
          AND e.variable_code = 'B01002_001E'
      `,
      compareFields: ["estimate"],
      tolerance: 1,
    },
  },

  {
    id: "simple-06",
    question:
      "How many people are unemployed in Wayne County, Michigan?",
    category: "simple",
    variableCategories: ["employment"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.county_name = 'Wayne County'
          AND g.state_name = 'Michigan'
          AND g.level = 'county'
          AND e.variable_code = 'B23025_005E'
      `,
      compareFields: ["estimate"],
      tolerance: 2000,
    },
  },

  {
    id: "simple-07",
    question:
      "What is the median gross rent in New York County (Manhattan), New York?",
    category: "simple",
    variableCategories: ["housing"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.county_name = 'New York County'
          AND g.state_name = 'New York'
          AND g.level = 'county'
          AND e.variable_code = 'B25064_001E'
      `,
      compareFields: ["estimate"],
      tolerance: 100,
    },
  },

  {
    id: "simple-08",
    question:
      "How many people in Vermont have a bachelor's degree?",
    category: "simple",
    variableCategories: ["education"],
    validation: {
      type: "spot_check",
      sql: `
        SELECT e.estimate
        FROM public.estimates e
        JOIN public.geography g ON g.geo_id = e.geo_id
        WHERE g.state_name = 'Vermont'
          AND g.level = 'state'
          AND e.variable_code = 'B15003_022E'
      `,
      compareFields: ["estimate"],
      tolerance: 2000,
    },
  },

  // -------------------------------------------------------------------------
  // RANKING (8)
  // -------------------------------------------------------------------------

  {
    id: "ranking-01",
    question: "What are the top 10 counties by total population?",
    category: "ranking",
    variableCategories: ["demographics"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 10, max: 10 },
        {
          type: "spot_check",
          sql: `
            SELECT g.county_name, g.state_name, e.estimate
            FROM public.estimates e
            JOIN public.geography g ON g.geo_id = e.geo_id
            WHERE g.level = 'county'
              AND e.variable_code = 'B01003_001E'
            ORDER BY e.estimate DESC NULLS LAST
            LIMIT 10
          `,
          compareFields: ["county_name", "state_name"],
        },
      ],
    },
  },

  {
    id: "ranking-02",
    question: "Which 5 states have the highest median household income?",
    category: "ranking",
    variableCategories: ["income"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 5, max: 5 },
        {
          type: "spot_check",
          sql: `
            SELECT g.state_name, e.estimate
            FROM public.estimates e
            JOIN public.geography g ON g.geo_id = e.geo_id
            WHERE g.level = 'state'
              AND e.variable_code = 'B19013_001E'
            ORDER BY e.estimate DESC NULLS LAST
            LIMIT 5
          `,
          compareFields: ["state_name"],
        },
      ],
    },
  },

  {
    id: "ranking-03",
    question:
      "Which 10 counties have the highest number of people living below the poverty line?",
    category: "ranking",
    variableCategories: ["poverty"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 10, max: 10 },
        {
          type: "spot_check",
          sql: `
            SELECT g.county_name, g.state_name, e.estimate
            FROM public.estimates e
            JOIN public.geography g ON g.geo_id = e.geo_id
            WHERE g.level = 'county'
              AND e.variable_code = 'B17001_002E'
            ORDER BY e.estimate DESC NULLS LAST
            LIMIT 10
          `,
          compareFields: ["county_name", "state_name"],
        },
      ],
    },
  },

  {
    id: "ranking-04",
    question:
      "Which 5 states have the lowest homeownership rate?",
    category: "ranking",
    variableCategories: ["housing"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 5, max: 5 },
        {
          type: "spot_check",
          sql: `
            SELECT g.state_name,
              ROUND(100.0 * owner.estimate / total.estimate, 1) AS homeownership_rate
            FROM public.estimates owner
            JOIN public.estimates total
              ON total.geo_id = owner.geo_id
             AND total.variable_code = 'B25003_001E'
            JOIN public.geography g ON g.geo_id = owner.geo_id
            WHERE owner.variable_code = 'B25003_002E'
              AND g.level = 'state'
              AND total.estimate > 0
            ORDER BY homeownership_rate ASC NULLS LAST
            LIMIT 5
          `,
          compareFields: ["state_name"],
        },
      ],
    },
  },

  {
    id: "ranking-05",
    question:
      "Which 10 states have the highest income inequality as measured by the Gini index?",
    category: "ranking",
    variableCategories: ["income"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 10, max: 10 },
        {
          type: "spot_check",
          sql: `
            SELECT g.state_name, e.estimate
            FROM public.estimates e
            JOIN public.geography g ON g.geo_id = e.geo_id
            WHERE g.level = 'state'
              AND e.variable_code = 'B19083_001E'
            ORDER BY e.estimate DESC NULLS LAST
            LIMIT 10
          `,
          compareFields: ["state_name"],
        },
      ],
    },
  },

  {
    id: "ranking-06",
    question:
      "Which 5 states have the most workers who work from home?",
    category: "ranking",
    variableCategories: ["transportation"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 5, max: 5 },
        {
          type: "spot_check",
          sql: `
            SELECT g.state_name, e.estimate
            FROM public.estimates e
            JOIN public.geography g ON g.geo_id = e.geo_id
            WHERE g.level = 'state'
              AND e.variable_code = 'B08301_021E'
            ORDER BY e.estimate DESC NULLS LAST
            LIMIT 5
          `,
          compareFields: ["state_name"],
        },
      ],
    },
  },

  {
    id: "ranking-07",
    question:
      "Which 10 counties have the most people with extremely long commutes (90 minutes or more)?",
    category: "ranking",
    variableCategories: ["transportation"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 10, max: 10 },
        {
          type: "spot_check",
          sql: `
            SELECT g.county_name, g.state_name, e.estimate
            FROM public.estimates e
            JOIN public.geography g ON g.geo_id = e.geo_id
            WHERE g.level = 'county'
              AND e.variable_code = 'B08303_013E'
            ORDER BY e.estimate DESC NULLS LAST
            LIMIT 10
          `,
          compareFields: ["county_name", "state_name"],
        },
      ],
    },
  },

  {
    id: "ranking-08",
    question:
      "What are the 10 counties with the highest median gross rent?",
    category: "ranking",
    variableCategories: ["housing"],
    validation: {
      type: "compound",
      checks: [
        { type: "row_count", min: 10, max: 10 },
        {
          type: "spot_check",
          sql: `
            SELECT g.county_name, g.state_name, e.estimate
            FROM public.estimates e
            JOIN public.geography g ON g.geo_id = e.geo_id
            WHERE g.level = 'county'
              AND e.variable_code = 'B25064_001E'
              AND e.estimate IS NOT NULL
            ORDER BY e.estimate DESC NULLS LAST
            LIMIT 10
          `,
          compareFields: ["county_name", "state_name"],
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  // CROSS-CATEGORY (8)
  // -------------------------------------------------------------------------

  {
    id: "cross-01",
    question:
      "Which counties have a median household income above $100,000 but a homeownership rate below 60%?",
    category: "cross_category",
    variableCategories: ["income", "housing"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        // Ground truth: 17 counties meet this criteria
        { type: "row_count", min: 10, max: 30 },
      ],
    },
  },

  {
    id: "cross-02",
    question:
      "Which states have an unemployment count above 200,000 and a median gross rent above $1,200?",
    category: "cross_category",
    variableCategories: ["employment", "housing"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 1, max: 20 },
      ],
    },
  },

  {
    id: "cross-03",
    question:
      "Show me counties with a population over 500,000 where more than 20% of residents live below the poverty line.",
    category: "cross_category",
    variableCategories: ["demographics", "poverty"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 1, max: 30 },
      ],
    },
  },

  {
    id: "cross-04",
    question:
      "Which states have more than 70% of workers driving alone to work and a median household income below $60,000?",
    category: "cross_category",
    variableCategories: ["transportation", "income"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 1, max: 30 },
      ],
    },
  },

  {
    id: "cross-05",
    question:
      "Find counties where more than 40% of adults have a bachelor's degree but the median household income is below $70,000.",
    category: "cross_category",
    variableCategories: ["education", "income"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 1, max: 100 },
      ],
    },
  },

  {
    id: "cross-06",
    question:
      "Which states have the highest ratio of renters to owner-occupied housing units?",
    category: "cross_category",
    variableCategories: ["housing"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 5, max: 60 },
        {
          type: "spot_check",
          sql: `
            SELECT g.state_name,
              ROUND(1.0 * renter.estimate / NULLIF(owner.estimate, 0), 3) AS renter_ratio
            FROM public.estimates renter
            JOIN public.estimates owner
              ON owner.geo_id = renter.geo_id
             AND owner.variable_code = 'B25003_002E'
            JOIN public.geography g ON g.geo_id = renter.geo_id
            WHERE renter.variable_code = 'B25003_003E'
              AND g.level = 'state'
              AND owner.estimate > 0
            ORDER BY renter_ratio DESC NULLS LAST
            LIMIT 1
          `,
          compareFields: ["state_name"],
        },
      ],
    },
  },

  {
    id: "cross-07",
    question:
      "What are the most populous counties where the median home value is below $200,000?",
    category: "cross_category",
    variableCategories: ["demographics", "housing"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 5, max: 100 },
      ],
    },
  },

  {
    id: "cross-08",
    question:
      "Which states have a high uninsured population (males 19 to 25 years with no coverage above 50,000) and median household income below $60,000?",
    category: "cross_category",
    variableCategories: ["health_insurance", "income"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 1, max: 30 },
      ],
    },
  },

  // -------------------------------------------------------------------------
  // AMBIGUOUS (6)
  // -------------------------------------------------------------------------

  {
    id: "ambiguous-01",
    question: "Where do rich people live?",
    category: "ambiguous",
    variableCategories: ["income"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "assumptions_present", minCount: 1 },
      ],
    },
  },

  {
    id: "ambiguous-02",
    question: "Which places are the most educated?",
    category: "ambiguous",
    variableCategories: ["education"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "assumptions_present", minCount: 1 },
      ],
    },
  },

  {
    id: "ambiguous-03",
    question: "Where is housing most affordable?",
    category: "ambiguous",
    variableCategories: ["housing", "income"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "assumptions_present", minCount: 1 },
      ],
    },
  },

  {
    id: "ambiguous-04",
    question: "What's the job market like in Ohio?",
    category: "ambiguous",
    variableCategories: ["employment"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "assumptions_present", minCount: 1 },
      ],
    },
  },

  {
    id: "ambiguous-05",
    question: "How racially diverse is Texas?",
    category: "ambiguous",
    variableCategories: ["demographics"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "assumptions_present", minCount: 1 },
      ],
    },
  },

  {
    id: "ambiguous-06",
    question: "Where are the worst commutes in America?",
    category: "ambiguous",
    variableCategories: ["transportation"],
    validation: {
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "assumptions_present", minCount: 1 },
      ],
    },
  },
];
