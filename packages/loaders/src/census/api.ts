/**
 * Census Bureau ACS 5-Year API client.
 *
 * All functions use Node's built-in fetch (Node 22+). The Census API returns
 * a 2D array of strings: row 0 is the header, subsequent rows are data.
 * All numeric values come back as strings and must be parsed; null/suppressed
 * data arrives as the string "null" or "-666666666".
 */

import type {
  CensusConfig,
  CensusApiResponse,
  GeoRecord,
  EstimateRecord,
  VariableDefinition,
} from "./types.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Census suppression sentinel. Treat as null. */
const SUPPRESSED_VALUE = "-666666666";

/** Maximum number of _E variables per request (paired with _M = 50 total vars). */
const MAX_ESTIMATE_VARS_PER_REQUEST = 24;

/** FIPS code for Rhode Island — used in smoke-test mode. */
export const SMOKE_STATE_FIPS = "44";

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Split an array into chunks of at most `size` elements.
 */
export function chunk<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
}

/**
 * Parse a Census API numeric string value.
 * Returns null for "null", empty string, or the suppressed-value sentinel.
 */
export function parseCensusNumber(raw: string | null | undefined): number | null {
  if (raw == null || raw === "" || raw === "null" || raw === SUPPRESSED_VALUE) return null;
  const n = Number(raw);
  return Number.isNaN(n) ? null : n;
}

/**
 * Sleep for `ms` milliseconds. Used to be polite to the Census API between
 * batch requests.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Low-level Census API GET with retry on 429 and 5xx.
 * Returns the parsed 2D string array from the Census JSON response.
 */
export async function censusGet(url: string, config: CensusConfig): Promise<CensusApiResponse> {
  const maxRetries = config.maxRetries ?? 3;
  const timeoutMs = config.requestTimeoutMs ?? 30_000;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const signal = AbortSignal.timeout(timeoutMs);

    let res: Response;
    try {
      res = await fetch(url, { signal });
    } catch (err) {
      if (attempt < maxRetries) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new Error(
        `Census API fetch failed after ${maxRetries + 1} attempts: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      );
    }

    if (res.status === 429 || res.status >= 500) {
      if (attempt < maxRetries) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new Error(`Census API error ${res.status} after ${maxRetries + 1} attempts: ${url}`);
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "(no body)");
      throw new Error(`Census API error ${res.status}: ${body}`);
    }

    const data = (await res.json()) as CensusApiResponse;
    return data;
  }

  // Unreachable, but TypeScript needs it
  throw new Error("Census API: exhausted retries");
}

/**
 * Build the base Census API URL for 5-Year ACS estimates.
 */
function baseUrl(config: CensusConfig): string {
  return `${config.baseUrl}/${config.vintage}/acs/acs5`;
}

// ---------------------------------------------------------------------------
// Geography fetchers
// ---------------------------------------------------------------------------

/**
 * Fetch all states (and DC + PR) from the ACS.
 * Returns one GeoRecord per state, level='state'.
 */
export async function fetchStates(config: CensusConfig): Promise<GeoRecord[]> {
  const url =
    `${baseUrl(config)}?get=NAME&for=state:*&key=${config.apiKey}`;

  const rows = await censusGet(url, config);
  // Row 0 is headers: ["NAME", "state"]
  return rows.slice(1).map((row) => {
    const [name, stateFips] = row as [string, string];
    return {
      geoId: stateFips,
      stateFips,
      countyFips: null,
      stateName: name,
      countyName: null,
      level: "state" as const,
    };
  });
}

/**
 * Fetch all counties for a given set of state FIPS codes (or all states with '*').
 * In smoke mode, only fetches counties for Rhode Island (FIPS 44).
 */
export async function fetchCounties(
  config: CensusConfig,
  stateFips: string = "*",
): Promise<GeoRecord[]> {
  const inClause = stateFips === "*" ? "state:*" : `state:${stateFips}`;
  const url =
    `${baseUrl(config)}?get=NAME&for=county:*&in=${inClause}&key=${config.apiKey}`;

  const rows = await censusGet(url, config);
  // Row 0 is headers: ["NAME", "state", "county"]
  return rows.slice(1).map((row) => {
    const [name, sFips, cFips] = row as [string, string, string];
    // NAME is "County Name, State Name" — split on ", " to get county name
    const commaIdx = name.lastIndexOf(", ");
    const countyName = commaIdx >= 0 ? name.slice(0, commaIdx) : name;
    const stateName = commaIdx >= 0 ? name.slice(commaIdx + 2) : "";
    return {
      geoId: sFips + cFips,      // 5-digit FIPS
      stateFips: sFips,
      countyFips: cFips,
      stateName,
      countyName,
      level: "county" as const,
    };
  });
}

// ---------------------------------------------------------------------------
// Estimates fetcher
// ---------------------------------------------------------------------------

/**
 * Fetch estimates for a set of variables at either state or county level.
 *
 * Batches variables into chunks of MAX_ESTIMATE_VARS_PER_REQUEST to stay
 * within Census API limits (each _E code is paired with its _M code, so
 * 24 estimate vars = 48 actual vars in the request, plus NAME = 49 total).
 *
 * Inserts a batchDelayMs pause between requests to be polite to the API.
 */
export async function fetchEstimates(
  config: CensusConfig,
  geoLevel: "state" | "county",
  variables: VariableDefinition[],
  stateFips?: string,
): Promise<EstimateRecord[]> {
  const batchDelay = config.batchDelayMs ?? 200;
  const batches = chunk(variables, MAX_ESTIMATE_VARS_PER_REQUEST);
  const results: EstimateRecord[] = [];

  for (let i = 0; i < batches.length; i++) {
    if (i > 0) await sleep(batchDelay);

    const batch = batches[i]!;
    const eCodes = batch.map((v) => v.code);
    const mCodes = batch.map((v) => v.code.replace(/E$/, "M"));
    const allCodes = [...eCodes, ...mCodes];

    let forClause: string;
    let inClause: string | null = null;

    if (geoLevel === "state") {
      // Restrict to a single state in smoke mode; otherwise fetch all states
      forClause = stateFips ? `state:${stateFips}` : "state:*";
    } else {
      // County — must add &in=state:* or restrict to one state
      forClause = "county:*";
      inClause = stateFips ? `state:${stateFips}` : "state:*";
    }

    const url = [
      `${baseUrl(config)}?get=NAME,${allCodes.join(",")}`,
      `&for=${forClause}`,
      inClause ? `&in=${inClause}` : "",
      `&key=${config.apiKey}`,
    ].join("");

    const rows = await censusGet(url, config);
    // Row 0: ["NAME", ...eCodes, ...mCodes, "state"] or ["NAME", ..., "state", "county"]
    const header = rows[0]!;
    const stateIdx = header.lastIndexOf("state");
    const countyIdx = header.indexOf("county");

    for (const row of rows.slice(1)) {
      const sFips = row[stateIdx] ?? "";
      const cFips = countyIdx >= 0 ? (row[countyIdx] ?? null) : null;
      const geoId = cFips ? sFips + cFips : sFips;

      for (let j = 0; j < eCodes.length; j++) {
        const eIdx = header.indexOf(eCodes[j]!);
        const mIdx = header.indexOf(mCodes[j]!);
        const estimate = parseCensusNumber(eIdx >= 0 ? row[eIdx] : null);
        const marginError = parseCensusNumber(mIdx >= 0 ? row[mIdx] : null);
        results.push({
          geoId,
          variableCode: eCodes[j]!,
          estimate,
          marginError,
        });
      }
    }
  }

  return results;
}
