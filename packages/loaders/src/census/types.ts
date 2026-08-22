/**
 * Shared types for the Census ACS loader.
 */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface CensusConfig {
  /** Census Bureau API key. Required for all data requests. */
  apiKey: string;
  /** ACS 5-Year vintage (data year). Default: 2024. */
  vintage: number;
  /** Census API base URL. Default: 'https://api.census.gov/data'. */
  baseUrl: string;
  /** pg connection string for the app/admin role. */
  databaseUrl: string;
  /** Voyage AI API key for embedding the schema. */
  voyageApiKey: string;
  /**
   * Smoke-test mode: restrict the load to a single state (Rhode Island,
   * FIPS 44) and a small subset of variables to validate the pipeline
   * quickly without a full Census API run.
   * Default: false.
   */
  smoke?: boolean;
  /**
   * Milliseconds to wait between Census API batch requests.
   * Default: 200 ms — polite to the Census API.
   */
  batchDelayMs?: number;
  /** Maximum fetch retries on 429/5xx. Default: 3. */
  maxRetries?: number;
  /** Fetch timeout in milliseconds. Default: 30_000. */
  requestTimeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Domain records (match the DB table schemas)
// ---------------------------------------------------------------------------

export type GeoLevel = "state" | "county";

export interface GeoRecord {
  geoId: string;         // 2-digit FIPS for states, 5-digit for counties
  stateFips: string;     // Always 2 digits
  countyFips: string | null;
  stateName: string;
  countyName: string | null;
  level: GeoLevel;
}

export interface VariableDefinition {
  /** ACS estimate variable code, e.g. 'B19013_001E'. */
  code: string;
  /** Human-readable label, cleaned of the 'Estimate!!' prefix. */
  label: string;
  /** The ACS table concept, e.g. 'Median Household Income'. */
  concept: string;
  /** Broad category for retrieval grouping. */
  category: VariableCategory;
  /** ACS group/table this variable belongs to, e.g. 'B19013'. */
  group: string;
}

export type VariableCategory =
  | "income"
  | "poverty"
  | "housing"
  | "employment"
  | "demographics"
  | "education"
  | "transportation"
  | "health_insurance";

export interface EstimateRecord {
  geoId: string;
  variableCode: string;
  estimate: number | null;
  marginError: number | null;
}

// ---------------------------------------------------------------------------
// Census API response shape
// ---------------------------------------------------------------------------

/**
 * The Census API returns a 2D array of strings. Row 0 is the header
 * (column names). Subsequent rows are data. All values are strings;
 * null/missing data is represented as the string "null" or an empty string.
 */
export type CensusApiResponse = string[][];

// ---------------------------------------------------------------------------
// Load summary
// ---------------------------------------------------------------------------

export interface LoadSummary {
  geographiesUpserted: number;
  variablesUpserted: number;
  estimatesUpserted: number;
  embeddingTokens: number;
  elapsedMs: number;
}
