/**
 * Curated ACS 5-Year variable list for pgsage v1.
 *
 * Source: 2024 ACS 5-Year Detailed Tables (https://api.census.gov/data/2024/acs/acs5)
 * Vintage: 2024
 *
 * Selection strategy:
 * - Include all variables from compact groups (single-value summaries, income
 *   brackets, housing, transportation, education).
 * - Cherry-pick totals and key breakdowns from large crosscut groups (poverty
 *   by sex×age, employment by sex×age, health insurance by sex×age, sex×age
 *   distribution) to avoid loading hundreds of rarely-queried sub-cells.
 * - All variables are estimate codes (_E suffix). Their paired margin-of-error
 *   codes (_M suffix) are fetched automatically by the API client.
 */

import type { VariableDefinition } from "./types.js";

export const CENSUS_VARIABLES: VariableDefinition[] = [
  // ==========================================================================
  // INCOME (B19001, B19013, B19301, B19083, B19049)
  // ==========================================================================

  // B19013 — Median Household Income
  {
    code: "B19013_001E",
    label: "Median household income in the past 12 months (in 2024 inflation-adjusted dollars)",
    concept: "Median Household Income in the Past 12 Months",
    category: "income",
    group: "B19013",
  },

  // B19301 — Per Capita Income
  {
    code: "B19301_001E",
    label: "Per capita income in the past 12 months (in 2024 inflation-adjusted dollars)",
    concept: "Per Capita Income in the Past 12 Months",
    category: "income",
    group: "B19301",
  },

  // B19083 — Gini Index
  {
    code: "B19083_001E",
    label: "Gini index of income inequality",
    concept: "Gini Index of Income Inequality",
    category: "income",
    group: "B19083",
  },

  // B19001 — Household Income Distribution (all 17 brackets)
  {
    code: "B19001_001E",
    label: "Total households",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_002E",
    label: "Households with income less than $10,000",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_003E",
    label: "Households with income $10,000 to $14,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_004E",
    label: "Households with income $15,000 to $19,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_005E",
    label: "Households with income $20,000 to $24,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_006E",
    label: "Households with income $25,000 to $29,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_007E",
    label: "Households with income $30,000 to $34,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_008E",
    label: "Households with income $35,000 to $39,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_009E",
    label: "Households with income $40,000 to $44,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_010E",
    label: "Households with income $45,000 to $49,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_011E",
    label: "Households with income $50,000 to $59,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_012E",
    label: "Households with income $60,000 to $74,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_013E",
    label: "Households with income $75,000 to $99,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_014E",
    label: "Households with income $100,000 to $124,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_015E",
    label: "Households with income $125,000 to $149,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_016E",
    label: "Households with income $150,000 to $199,999",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },
  {
    code: "B19001_017E",
    label: "Households with income $200,000 or more",
    concept: "Household Income in the Past 12 Months",
    category: "income",
    group: "B19001",
  },

  // B19049 — Median Household Income by Age of Householder
  {
    code: "B19049_001E",
    label: "Median household income — all householders",
    concept: "Median Household Income by Age of Householder",
    category: "income",
    group: "B19049",
  },
  {
    code: "B19049_002E",
    label: "Median household income — householder under 25 years",
    concept: "Median Household Income by Age of Householder",
    category: "income",
    group: "B19049",
  },
  {
    code: "B19049_003E",
    label: "Median household income — householder 25 to 44 years",
    concept: "Median Household Income by Age of Householder",
    category: "income",
    group: "B19049",
  },
  {
    code: "B19049_004E",
    label: "Median household income — householder 45 to 64 years",
    concept: "Median Household Income by Age of Householder",
    category: "income",
    group: "B19049",
  },
  {
    code: "B19049_005E",
    label: "Median household income — householder 65 years and over",
    concept: "Median Household Income by Age of Householder",
    category: "income",
    group: "B19049",
  },

  // ==========================================================================
  // POVERTY (B17001 — cherry-picked totals only)
  // ==========================================================================

  {
    code: "B17001_001E",
    label: "Total population for poverty determination",
    concept: "Poverty Status in the Past 12 Months by Sex by Age",
    category: "poverty",
    group: "B17001",
  },
  {
    code: "B17001_002E",
    label: "Population with income below poverty level",
    concept: "Poverty Status in the Past 12 Months by Sex by Age",
    category: "poverty",
    group: "B17001",
  },
  {
    code: "B17001_003E",
    label: "Males with income below poverty level",
    concept: "Poverty Status in the Past 12 Months by Sex by Age",
    category: "poverty",
    group: "B17001",
  },
  {
    code: "B17001_017E",
    label: "Females with income below poverty level",
    concept: "Poverty Status in the Past 12 Months by Sex by Age",
    category: "poverty",
    group: "B17001",
  },
  {
    code: "B17001_031E",
    label: "Population with income at or above poverty level",
    concept: "Poverty Status in the Past 12 Months by Sex by Age",
    category: "poverty",
    group: "B17001",
  },

  // ==========================================================================
  // HOUSING (B25001, B25002, B25003, B25034, B25035, B25064, B25070, B25071, B25077)
  // ==========================================================================

  // B25001 — Housing Units
  {
    code: "B25001_001E",
    label: "Total housing units",
    concept: "Housing Units",
    category: "housing",
    group: "B25001",
  },

  // B25002 — Occupancy Status
  {
    code: "B25002_001E",
    label: "Total housing units (occupancy status)",
    concept: "Occupancy Status",
    category: "housing",
    group: "B25002",
  },
  {
    code: "B25002_002E",
    label: "Occupied housing units",
    concept: "Occupancy Status",
    category: "housing",
    group: "B25002",
  },
  {
    code: "B25002_003E",
    label: "Vacant housing units",
    concept: "Occupancy Status",
    category: "housing",
    group: "B25002",
  },

  // B25003 — Tenure (owner/renter)
  {
    code: "B25003_001E",
    label: "Total occupied housing units",
    concept: "Tenure",
    category: "housing",
    group: "B25003",
  },
  {
    code: "B25003_002E",
    label: "Owner-occupied housing units",
    concept: "Tenure",
    category: "housing",
    group: "B25003",
  },
  {
    code: "B25003_003E",
    label: "Renter-occupied housing units",
    concept: "Tenure",
    category: "housing",
    group: "B25003",
  },

  // B25034 — Year Structure Built
  {
    code: "B25034_001E",
    label: "Total housing units (year built)",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_002E",
    label: "Housing units built 2020 or later",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_003E",
    label: "Housing units built 2010 to 2019",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_004E",
    label: "Housing units built 2000 to 2009",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_005E",
    label: "Housing units built 1990 to 1999",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_006E",
    label: "Housing units built 1980 to 1989",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_007E",
    label: "Housing units built 1970 to 1979",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_008E",
    label: "Housing units built 1960 to 1969",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_009E",
    label: "Housing units built 1950 to 1959",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_010E",
    label: "Housing units built 1940 to 1949",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },
  {
    code: "B25034_011E",
    label: "Housing units built 1939 or earlier",
    concept: "Year Structure Built",
    category: "housing",
    group: "B25034",
  },

  // B25035 — Median Year Structure Built
  {
    code: "B25035_001E",
    label: "Median year structure built",
    concept: "Median Year Structure Built",
    category: "housing",
    group: "B25035",
  },

  // B25064 — Median Gross Rent
  {
    code: "B25064_001E",
    label: "Median gross rent (dollars)",
    concept: "Median Gross Rent",
    category: "housing",
    group: "B25064",
  },

  // B25071 — Median Gross Rent as % of Income
  {
    code: "B25071_001E",
    label: "Median gross rent as a percentage of household income",
    concept: "Median Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25071",
  },

  // B25077 — Median Home Value
  {
    code: "B25077_001E",
    label: "Median value of owner-occupied housing units (dollars)",
    concept: "Median Value (Dollars)",
    category: "housing",
    group: "B25077",
  },

  // B25070 — Gross Rent as % of Income (all 11 brackets)
  {
    code: "B25070_001E",
    label: "Total renter-occupied housing units (rent as % of income)",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_002E",
    label: "Renter-occupied units paying less than 10% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_003E",
    label: "Renter-occupied units paying 10.0 to 14.9% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_004E",
    label: "Renter-occupied units paying 15.0 to 19.9% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_005E",
    label: "Renter-occupied units paying 20.0 to 24.9% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_006E",
    label: "Renter-occupied units paying 25.0 to 29.9% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_007E",
    label: "Renter-occupied units paying 30.0 to 34.9% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_008E",
    label: "Renter-occupied units paying 35.0 to 39.9% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_009E",
    label: "Renter-occupied units paying 40.0 to 49.9% of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_010E",
    label: "Renter-occupied units paying 50% or more of income on rent",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },
  {
    code: "B25070_011E",
    label: "Renter-occupied units with rent as % of income not computed",
    concept: "Gross Rent as a Percentage of Household Income",
    category: "housing",
    group: "B25070",
  },

  // ==========================================================================
  // EMPLOYMENT (B23025, B23001 cherry-picked)
  // ==========================================================================

  // B23025 — Employment Status summary (all 7)
  {
    code: "B23025_001E",
    label: "Total population 16 years and over",
    concept: "Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23025",
  },
  {
    code: "B23025_002E",
    label: "Population 16+ in labor force",
    concept: "Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23025",
  },
  {
    code: "B23025_003E",
    label: "Civilian labor force population 16+",
    concept: "Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23025",
  },
  {
    code: "B23025_004E",
    label: "Civilian labor force population 16+ — employed",
    concept: "Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23025",
  },
  {
    code: "B23025_005E",
    label: "Civilian labor force population 16+ — unemployed",
    concept: "Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23025",
  },
  {
    code: "B23025_006E",
    label: "Population 16+ in Armed Forces",
    concept: "Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23025",
  },
  {
    code: "B23025_007E",
    label: "Population 16+ not in labor force",
    concept: "Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23025",
  },

  // B23001 — Employment by sex by age (cherry-picked: totals per age group)
  {
    code: "B23001_001E",
    label: "Total population 16+ (employment by sex by age)",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_002E",
    label: "Total males 16+",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_088E",
    label: "Total females 16+",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  // Male age groups — total for each bracket
  {
    code: "B23001_003E",
    label: "Males 16 to 19 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_010E",
    label: "Males 20 and 21 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_017E",
    label: "Males 22 to 24 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_024E",
    label: "Males 25 to 29 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_031E",
    label: "Males 30 to 34 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_038E",
    label: "Males 35 to 44 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_045E",
    label: "Males 45 to 54 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_052E",
    label: "Males 55 to 59 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_059E",
    label: "Males 60 and 61 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_066E",
    label: "Males 62 to 64 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_073E",
    label: "Males 65 to 69 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_078E",
    label: "Males 70 to 74 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_083E",
    label: "Males 75 years and over",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  // Female age groups — total for each bracket
  {
    code: "B23001_089E",
    label: "Females 16 to 19 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_096E",
    label: "Females 20 and 21 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_103E",
    label: "Females 22 to 24 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_110E",
    label: "Females 25 to 29 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_117E",
    label: "Females 30 to 34 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_124E",
    label: "Females 35 to 44 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_131E",
    label: "Females 45 to 54 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_138E",
    label: "Females 55 to 59 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_145E",
    label: "Females 60 and 61 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_152E",
    label: "Females 62 to 64 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_159E",
    label: "Females 65 to 69 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_164E",
    label: "Females 70 to 74 years",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },
  {
    code: "B23001_169E",
    label: "Females 75 years and over",
    concept: "Sex by Age by Employment Status for the Population 16 Years and Over",
    category: "employment",
    group: "B23001",
  },

  // ==========================================================================
  // DEMOGRAPHICS (B01001, B01002, B01003, B02001, B03003)
  // ==========================================================================

  // B01003 — Total Population
  {
    code: "B01003_001E",
    label: "Total population",
    concept: "Total Population",
    category: "demographics",
    group: "B01003",
  },

  // B01002 — Median Age by Sex
  {
    code: "B01002_001E",
    label: "Median age — total",
    concept: "Median Age by Sex",
    category: "demographics",
    group: "B01002",
  },
  {
    code: "B01002_002E",
    label: "Median age — male",
    concept: "Median Age by Sex",
    category: "demographics",
    group: "B01002",
  },
  {
    code: "B01002_003E",
    label: "Median age — female",
    concept: "Median Age by Sex",
    category: "demographics",
    group: "B01002",
  },

  // B02001 — Race (all 10)
  {
    code: "B02001_001E",
    label: "Total population (race)",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_002E",
    label: "White alone",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_003E",
    label: "Black or African American alone",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_004E",
    label: "American Indian and Alaska Native alone",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_005E",
    label: "Asian alone",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_006E",
    label: "Native Hawaiian and Other Pacific Islander alone",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_007E",
    label: "Some other race alone",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_008E",
    label: "Two or more races",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_009E",
    label: "Two or more races — two races including some other race",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },
  {
    code: "B02001_010E",
    label: "Two or more races — two races excluding some other race, and three or more races",
    concept: "Race",
    category: "demographics",
    group: "B02001",
  },

  // B03003 — Hispanic or Latino Origin (all 3)
  {
    code: "B03003_001E",
    label: "Total population (Hispanic or Latino origin)",
    concept: "Hispanic or Latino Origin",
    category: "demographics",
    group: "B03003",
  },
  {
    code: "B03003_002E",
    label: "Not Hispanic or Latino",
    concept: "Hispanic or Latino Origin",
    category: "demographics",
    group: "B03003",
  },
  {
    code: "B03003_003E",
    label: "Hispanic or Latino",
    concept: "Hispanic or Latino Origin",
    category: "demographics",
    group: "B03003",
  },

  // B01001 — Sex by Age (cherry-picked: totals + broad groups)
  {
    code: "B01001_001E",
    label: "Total population (sex by age)",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_002E",
    label: "Total male population",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_026E",
    label: "Total female population",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  // Male age groups
  {
    code: "B01001_003E",
    label: "Male population under 5 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_004E",
    label: "Male population 5 to 9 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_005E",
    label: "Male population 10 to 14 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_006E",
    label: "Male population 15 to 17 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_011E",
    label: "Male population 25 to 29 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_012E",
    label: "Male population 30 to 34 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_013E",
    label: "Male population 35 to 39 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_014E",
    label: "Male population 40 to 44 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_015E",
    label: "Male population 45 to 49 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_020E",
    label: "Male population 65 and 66 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_022E",
    label: "Male population 70 to 74 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_025E",
    label: "Male population 85 years and over",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  // Female age groups
  {
    code: "B01001_027E",
    label: "Female population under 5 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_028E",
    label: "Female population 5 to 9 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_029E",
    label: "Female population 10 to 14 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_030E",
    label: "Female population 15 to 17 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_035E",
    label: "Female population 25 to 29 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_036E",
    label: "Female population 30 to 34 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_037E",
    label: "Female population 35 to 39 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_038E",
    label: "Female population 40 to 44 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_039E",
    label: "Female population 45 to 49 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_044E",
    label: "Female population 65 and 66 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_046E",
    label: "Female population 70 to 74 years",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },
  {
    code: "B01001_049E",
    label: "Female population 85 years and over",
    concept: "Sex by Age",
    category: "demographics",
    group: "B01001",
  },

  // ==========================================================================
  // EDUCATION (B15003 — all 25)
  // ==========================================================================

  {
    code: "B15003_001E",
    label: "Total population 25 years and over (educational attainment)",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_002E",
    label: "Population 25+ — no schooling completed",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_003E",
    label: "Population 25+ — nursery school",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_004E",
    label: "Population 25+ — kindergarten",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_005E",
    label: "Population 25+ — 1st grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_006E",
    label: "Population 25+ — 2nd grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_007E",
    label: "Population 25+ — 3rd grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_008E",
    label: "Population 25+ — 4th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_009E",
    label: "Population 25+ — 5th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_010E",
    label: "Population 25+ — 6th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_011E",
    label: "Population 25+ — 7th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_012E",
    label: "Population 25+ — 8th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_013E",
    label: "Population 25+ — 9th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_014E",
    label: "Population 25+ — 10th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_015E",
    label: "Population 25+ — 11th grade",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_016E",
    label: "Population 25+ — 12th grade, no diploma",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_017E",
    label: "Population 25+ — regular high school diploma",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_018E",
    label: "Population 25+ — GED or alternative credential",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_019E",
    label: "Population 25+ — some college, less than 1 year",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_020E",
    label: "Population 25+ — some college, 1 or more years, no degree",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_021E",
    label: "Population 25+ — associate's degree",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_022E",
    label: "Population 25+ — bachelor's degree",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_023E",
    label: "Population 25+ — master's degree",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_024E",
    label: "Population 25+ — professional school degree",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },
  {
    code: "B15003_025E",
    label: "Population 25+ — doctorate degree",
    concept: "Educational Attainment for the Population 25 Years and Over",
    category: "education",
    group: "B15003",
  },

  // ==========================================================================
  // TRANSPORTATION (B08301, B08303 — all variables)
  // ==========================================================================

  // B08301 — Means of Transportation to Work (all 21)
  {
    code: "B08301_001E",
    label: "Total workers 16 years and over (means of transportation)",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_002E",
    label: "Workers commuting by car, truck, or van",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_003E",
    label: "Workers who drove alone",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_004E",
    label: "Workers who carpooled",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_005E",
    label: "Workers in 2-person carpool",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_006E",
    label: "Workers in 3-person carpool",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_007E",
    label: "Workers in 4-person carpool",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_008E",
    label: "Workers in 5- or 6-person carpool",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_009E",
    label: "Workers in 7-or-more-person carpool",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_010E",
    label: "Workers using public transportation",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_011E",
    label: "Workers commuting by bus",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_012E",
    label: "Workers commuting by subway or elevated rail",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_013E",
    label: "Workers commuting by long-distance train or commuter rail",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_014E",
    label: "Workers commuting by light rail, streetcar or trolley",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_015E",
    label: "Workers commuting by ferryboat",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_016E",
    label: "Workers using taxi or ride-hailing services",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_017E",
    label: "Workers commuting by motorcycle",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_018E",
    label: "Workers commuting by bicycle",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_019E",
    label: "Workers who walked to work",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_020E",
    label: "Workers using other means of transportation",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },
  {
    code: "B08301_021E",
    label: "Workers who worked from home",
    concept: "Means of Transportation to Work",
    category: "transportation",
    group: "B08301",
  },

  // B08303 — Travel Time to Work (all 13)
  {
    code: "B08303_001E",
    label: "Total workers 16+ with a commute (travel time)",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_002E",
    label: "Workers with commute less than 5 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_003E",
    label: "Workers with commute 5 to 9 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_004E",
    label: "Workers with commute 10 to 14 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_005E",
    label: "Workers with commute 15 to 19 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_006E",
    label: "Workers with commute 20 to 24 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_007E",
    label: "Workers with commute 25 to 29 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_008E",
    label: "Workers with commute 30 to 34 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_009E",
    label: "Workers with commute 35 to 39 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_010E",
    label: "Workers with commute 40 to 44 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_011E",
    label: "Workers with commute 45 to 59 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_012E",
    label: "Workers with commute 60 to 89 minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },
  {
    code: "B08303_013E",
    label: "Workers with commute 90 or more minutes",
    concept: "Travel Time to Work",
    category: "transportation",
    group: "B08303",
  },

  // ==========================================================================
  // HEALTH INSURANCE (B27001 — cherry-picked: totals + with/without per age)
  // ==========================================================================

  {
    code: "B27001_001E",
    label: "Total civilian noninstitutionalized population (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_002E",
    label: "Total male population (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_030E",
    label: "Total female population (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  // Male age groups — total, with coverage, without coverage
  {
    code: "B27001_003E",
    label: "Males under 6 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_004E",
    label: "Males under 6 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_005E",
    label: "Males under 6 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_006E",
    label: "Males 6 to 18 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_007E",
    label: "Males 6 to 18 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_008E",
    label: "Males 6 to 18 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_009E",
    label: "Males 19 to 25 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_010E",
    label: "Males 19 to 25 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_011E",
    label: "Males 19 to 25 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_018E",
    label: "Males 45 to 54 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_019E",
    label: "Males 45 to 54 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_020E",
    label: "Males 45 to 54 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_021E",
    label: "Males 55 to 64 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_022E",
    label: "Males 55 to 64 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_023E",
    label: "Males 55 to 64 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_024E",
    label: "Males 65 to 74 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_025E",
    label: "Males 65 to 74 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_026E",
    label: "Males 65 to 74 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_027E",
    label: "Males 75 years and over (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_028E",
    label: "Males 75 years and over with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_029E",
    label: "Males 75 years and over with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  // Female age groups — total, with coverage, without coverage
  {
    code: "B27001_031E",
    label: "Females under 6 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_032E",
    label: "Females under 6 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_033E",
    label: "Females under 6 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_034E",
    label: "Females 6 to 18 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_035E",
    label: "Females 6 to 18 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_036E",
    label: "Females 6 to 18 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_037E",
    label: "Females 19 to 25 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_038E",
    label: "Females 19 to 25 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_039E",
    label: "Females 19 to 25 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_046E",
    label: "Females 45 to 54 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_047E",
    label: "Females 45 to 54 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_048E",
    label: "Females 45 to 54 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_049E",
    label: "Females 55 to 64 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_050E",
    label: "Females 55 to 64 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_051E",
    label: "Females 55 to 64 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_052E",
    label: "Females 65 to 74 years (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_053E",
    label: "Females 65 to 74 years with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_054E",
    label: "Females 65 to 74 years with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_055E",
    label: "Females 75 years and over (health insurance)",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_056E",
    label: "Females 75 years and over with health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
  {
    code: "B27001_057E",
    label: "Females 75 years and over with no health insurance coverage",
    concept: "Health Insurance Coverage Status by Sex by Age",
    category: "health_insurance",
    group: "B27001",
  },
];

/**
 * All valid VariableCategory values.
 */
export const VARIABLE_CATEGORIES: VariableDefinition["category"][] = [
  "income",
  "poverty",
  "housing",
  "employment",
  "demographics",
  "education",
  "transportation",
  "health_insurance",
];

/**
 * A small subset of variables used for smoke-test runs (--smoke flag).
 * Covers all 8 categories with 1-2 representative variables each.
 */
export const SMOKE_TEST_VARIABLES: VariableDefinition[] = CENSUS_VARIABLES.filter((v) =>
  [
    "B19013_001E", // median household income
    "B17001_002E", // population below poverty
    "B25077_001E", // median home value
    "B23025_005E", // unemployed
    "B01003_001E", // total population
    "B15003_022E", // bachelor's degree
    "B08301_003E", // drove alone
    "B27001_004E", // males under 6 with health insurance
  ].includes(v.code),
);
