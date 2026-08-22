import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  chunk,
  parseCensusNumber,
  censusGet,
  fetchStates,
  fetchCounties,
  fetchEstimates,
  SMOKE_STATE_FIPS,
} from "./api.js";
import type { CensusConfig } from "./types.js";

// ---------------------------------------------------------------------------
// Test config
// ---------------------------------------------------------------------------

const TEST_CONFIG: CensusConfig = {
  apiKey: "TEST_KEY",
  vintage: 2024,
  baseUrl: "https://api.census.gov/data",
  databaseUrl: "postgres://test",
  voyageApiKey: "VOYAGE_KEY",
  batchDelayMs: 0,   // no delay in tests
  maxRetries: 0,     // fail fast in tests
};

// ---------------------------------------------------------------------------
// Mock fetch helper
// ---------------------------------------------------------------------------

function mockFetch(responseBody: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(responseBody),
    text: vi.fn().mockResolvedValue(String(responseBody)),
  });
}

// ---------------------------------------------------------------------------
// chunk()
// ---------------------------------------------------------------------------

describe("chunk()", () => {
  it("splits an array into equal-sized chunks", () => {
    expect(chunk([1, 2, 3, 4, 5, 6], 2)).toEqual([[1, 2], [3, 4], [5, 6]]);
  });

  it("handles a remainder chunk", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns a single chunk when array is shorter than size", () => {
    expect(chunk([1, 2], 10)).toEqual([[1, 2]]);
  });

  it("returns empty array for empty input", () => {
    expect(chunk([], 5)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// parseCensusNumber()
// ---------------------------------------------------------------------------

describe("parseCensusNumber()", () => {
  it("parses a valid integer string", () => {
    expect(parseCensusNumber("12345")).toBe(12345);
  });

  it("parses a valid float string", () => {
    expect(parseCensusNumber("3.14")).toBeCloseTo(3.14);
  });

  it("returns null for 'null'", () => {
    expect(parseCensusNumber("null")).toBeNull();
  });

  it("returns null for the Census suppression sentinel", () => {
    expect(parseCensusNumber("-666666666")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(parseCensusNumber("")).toBeNull();
  });

  it("returns null for null input", () => {
    expect(parseCensusNumber(null)).toBeNull();
  });

  it("returns null for undefined input", () => {
    expect(parseCensusNumber(undefined)).toBeNull();
  });

  it("returns null for non-numeric strings", () => {
    expect(parseCensusNumber("N/A")).toBeNull();
  });

  it("handles negative values (margin of error)", () => {
    expect(parseCensusNumber("-500")).toBe(-500);
  });
});

// ---------------------------------------------------------------------------
// censusGet()
// ---------------------------------------------------------------------------

describe("censusGet()", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch([["NAME", "state"], ["Rhode Island", "44"]]));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns parsed JSON array on success", async () => {
    const result = await censusGet("https://example.com", TEST_CONFIG);
    expect(result).toEqual([["NAME", "state"], ["Rhode Island", "44"]]);
  });

  it("throws on non-ok status (e.g. 400)", async () => {
    vi.stubGlobal("fetch", mockFetch("Bad Request", 400));
    await expect(censusGet("https://example.com", TEST_CONFIG)).rejects.toThrow("400");
  });

  it("throws after exhausting retries on 500", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, text: vi.fn().mockResolvedValue("") }),
    );
    await expect(censusGet("https://example.com", { ...TEST_CONFIG, maxRetries: 2 })).rejects.toThrow(
      "500",
    );
  });
});

// ---------------------------------------------------------------------------
// fetchStates()
// ---------------------------------------------------------------------------

describe("fetchStates()", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("builds correct URL with API key", async () => {
    const mockGet = mockFetch([["NAME", "state"], ["Rhode Island", "44"]]);
    vi.stubGlobal("fetch", mockGet);

    await fetchStates(TEST_CONFIG);

    const calledUrl = (mockGet.mock.calls[0] as [string])[0];
    expect(calledUrl).toContain("for=state:*");
    expect(calledUrl).toContain("key=TEST_KEY");
    expect(calledUrl).toContain("2024/acs/acs5");
  });

  it("parses state rows into GeoRecords", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        ["NAME", "state"],
        ["Rhode Island", "44"],
        ["Alaska", "02"],
      ]),
    );

    const records = await fetchStates(TEST_CONFIG);
    expect(records).toHaveLength(2);
    expect(records[0]).toEqual({
      geoId: "44",
      stateFips: "44",
      countyFips: null,
      stateName: "Rhode Island",
      countyName: null,
      level: "state",
    });
    expect(records[1]!.stateName).toBe("Alaska");
  });
});

// ---------------------------------------------------------------------------
// fetchCounties()
// ---------------------------------------------------------------------------

describe("fetchCounties()", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses wildcard for all states by default", async () => {
    const mockGet = mockFetch([["NAME", "state", "county"]]);
    vi.stubGlobal("fetch", mockGet);

    await fetchCounties(TEST_CONFIG);

    const calledUrl = (mockGet.mock.calls[0] as [string])[0];
    expect(calledUrl).toContain("in=state:*");
  });

  it("restricts to a single state FIPS when provided", async () => {
    const mockGet = mockFetch([["NAME", "state", "county"]]);
    vi.stubGlobal("fetch", mockGet);

    await fetchCounties(TEST_CONFIG, SMOKE_STATE_FIPS);

    const calledUrl = (mockGet.mock.calls[0] as [string])[0];
    expect(calledUrl).toContain(`in=state:${SMOKE_STATE_FIPS}`);
  });

  it("parses county rows into GeoRecords with 5-digit geoId", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        ["NAME", "state", "county"],
        ["Providence County, Rhode Island", "44", "007"],
      ]),
    );

    const records = await fetchCounties(TEST_CONFIG);
    expect(records).toHaveLength(1);
    expect(records[0]).toEqual({
      geoId: "44007",
      stateFips: "44",
      countyFips: "007",
      stateName: "Rhode Island",
      countyName: "Providence County",
      level: "county",
    });
  });
});

// ---------------------------------------------------------------------------
// fetchEstimates()
// ---------------------------------------------------------------------------

describe("fetchEstimates()", () => {
  afterEach(() => vi.unstubAllGlobals());

  const twoVars = [
    { code: "B19013_001E", label: "Median income", concept: "Median Income", category: "income" as const, group: "B19013" },
    { code: "B01003_001E", label: "Total pop", concept: "Population", category: "demographics" as const, group: "B01003" },
  ];

  it("fetches paired _E and _M codes in a single request", async () => {
    const mockGet = mockFetch([
      ["NAME", "B19013_001E", "B01003_001E", "B19013_001M", "B01003_001M", "state"],
      ["Rhode Island", "75000", "1100000", "500", "100", "44"],
    ]);
    vi.stubGlobal("fetch", mockGet);

    const records = await fetchEstimates(TEST_CONFIG, "state", twoVars);

    const calledUrl = (mockGet.mock.calls[0] as [string])[0];
    expect(calledUrl).toContain("B19013_001E");
    expect(calledUrl).toContain("B19013_001M");
    expect(calledUrl).toContain("B01003_001E");
    expect(calledUrl).toContain("B01003_001M");
    expect(records).toHaveLength(2);
  });

  it("returns correct estimate and marginError values", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        ["NAME", "B19013_001E", "B19013_001M", "state"],
        ["Rhode Island", "75000", "500", "44"],
      ]),
    );

    const records = await fetchEstimates(TEST_CONFIG, "state", [twoVars[0]!]);
    expect(records[0]).toMatchObject({
      geoId: "44",
      variableCode: "B19013_001E",
      estimate: 75000,
      marginError: 500,
    });
  });

  it("maps null/suppressed values to null", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        ["NAME", "B19013_001E", "B19013_001M", "state"],
        ["Alaska", "null", "-666666666", "02"],
      ]),
    );

    const records = await fetchEstimates(TEST_CONFIG, "state", [twoVars[0]!]);
    expect(records[0]!.estimate).toBeNull();
    expect(records[0]!.marginError).toBeNull();
  });

  it("builds a 5-digit geoId for county-level estimates", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        ["NAME", "B01003_001E", "B01003_001M", "state", "county"],
        ["Providence County, Rhode Island", "650000", "200", "44", "007"],
      ]),
    );

    const records = await fetchEstimates(TEST_CONFIG, "county", [twoVars[1]!]);
    expect(records[0]!.geoId).toBe("44007");
  });

  it("batches into multiple requests when variables exceed limit", async () => {
    // Create 30 fake variables — should split into at least 2 requests
    const manyVars = Array.from({ length: 30 }, (_, i) => ({
      code: `B19001_${String(i + 1).padStart(3, "0")}E`,
      label: `var ${i}`,
      concept: "Income",
      category: "income" as const,
      group: "B19001",
    }));

    const mockGet = mockFetch([["NAME", "state"]]);
    vi.stubGlobal("fetch", mockGet);

    await fetchEstimates(TEST_CONFIG, "state", manyVars);

    // 30 vars / 24 per batch = 2 requests
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});
