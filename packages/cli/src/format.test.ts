/**
 * format.ts unit tests — pure formatting functions, no DB/LLM calls.
 */

import { describe, it, expect } from "vitest";
import { formatTable, formatJson, formatSql, formatRaw } from "./format.js";
import type { QueryResponse } from "@pgsage/core";

// Disable chalk colours in tests so assertions work on plain strings
process.env["FORCE_COLOR"] = "0";

function makeResponse(overrides: Partial<QueryResponse> = {}): QueryResponse {
  return {
    answer: "test answer",
    sql: "SELECT 1",
    assumptions: [],
    rows: [],
    rowCount: 0,
    fields: [],
    truncated: false,
    attempts: [],
    displayHint: "table",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// formatTable
// ---------------------------------------------------------------------------

describe("formatTable", () => {
  it("shows 'No results returned' when rowCount is 0", () => {
    const out = formatTable(makeResponse());
    expect(out).toContain("No results");
  });

  it("renders header row from fields", () => {
    const resp = makeResponse({
      fields: ["state_name", "estimate"],
      rows: [{ state_name: "Rhode Island", estimate: "87796" }],
      rowCount: 1,
    });
    const out = formatTable(resp);
    expect(out).toContain("state_name");
    expect(out).toContain("estimate");
    expect(out).toContain("Rhode Island");
    expect(out).toContain("87796");
  });

  it("shows row count in footer", () => {
    const resp = makeResponse({
      fields: ["x"],
      rows: [{ x: "1" }, { x: "2" }],
      rowCount: 2,
    });
    const out = formatTable(resp);
    expect(out).toContain("2 rows");
  });

  it("shows singular 'row' for rowCount 1", () => {
    const resp = makeResponse({
      fields: ["x"],
      rows: [{ x: "1" }],
      rowCount: 1,
    });
    const out = formatTable(resp);
    expect(out).toContain("1 row");
    expect(out).not.toContain("1 rows");
  });

  it("shows truncation notice when truncated is true", () => {
    const resp = makeResponse({
      fields: ["x"],
      rows: Array.from({ length: 5 }, (_, i) => ({ x: String(i) })),
      rowCount: 5,
      truncated: true,
    });
    const out = formatTable(resp);
    expect(out).toContain("truncated");
  });

  it("renders assumptions in footer", () => {
    const resp = makeResponse({
      fields: ["x"],
      rows: [{ x: "1" }],
      rowCount: 1,
      assumptions: ["Assuming state-level data.", "Using B19013_001E."],
    });
    const out = formatTable(resp);
    expect(out).toContain("Assumptions");
    expect(out).toContain("Assuming state-level data.");
    expect(out).toContain("Using B19013_001E.");
  });

  it("renders SQL in footer", () => {
    const resp = makeResponse({
      fields: ["x"],
      rows: [{ x: "1" }],
      rowCount: 1,
      sql: "SELECT 42 AS x",
    });
    const out = formatTable(resp);
    expect(out).toContain("SQL:");
    expect(out).toContain("SELECT 42 AS x");
  });

  it("shows self-correction notice when attempts exist", () => {
    const resp = makeResponse({
      fields: ["x"],
      rows: [{ x: "1" }],
      rowCount: 1,
      attempts: [{ sql: "SELECT bad", error: "syntax error" }],
    });
    const out = formatTable(resp);
    expect(out).toContain("Self-corrected");
    expect(out).toContain("1 failed attempt");
  });

  it("renders null cell values as 'null'", () => {
    const resp = makeResponse({
      fields: ["x"],
      rows: [{ x: null }],
      rowCount: 1,
    });
    const out = formatTable(resp);
    expect(out).toContain("null");
  });

  it("truncates long cell values to 40 chars", () => {
    const long = "A".repeat(50);
    const resp = makeResponse({
      fields: ["x"],
      rows: [{ x: long }],
      rowCount: 1,
    });
    const out = formatTable(resp);
    expect(out).toContain("...");
    expect(out).not.toContain(long);
  });

  it("falls back to row keys when fields array is empty", () => {
    const resp = makeResponse({
      fields: [],
      rows: [{ county_name: "Providence County", estimate: "78787" }],
      rowCount: 1,
    });
    const out = formatTable(resp);
    expect(out).toContain("county_name");
    expect(out).toContain("Providence County");
  });
});

// ---------------------------------------------------------------------------
// formatJson
// ---------------------------------------------------------------------------

describe("formatJson", () => {
  it("returns valid JSON", () => {
    const resp = makeResponse({ sql: "SELECT 1", rowCount: 0 });
    const json = formatJson(resp);
    expect(() => { JSON.parse(json); }).not.toThrow();
  });

  it("includes all QueryResponse fields", () => {
    const resp = makeResponse({
      sql: "SELECT 42",
      assumptions: ["one assumption"],
      rows: [{ x: 42 }],
      rowCount: 1,
    });
    const parsed = JSON.parse(formatJson(resp)) as Record<string, unknown>;
    expect(parsed["sql"]).toBe("SELECT 42");
    expect(parsed["assumptions"]).toEqual(["one assumption"]);
    expect(parsed["rowCount"]).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// formatSql
// ---------------------------------------------------------------------------

describe("formatSql", () => {
  it("returns only the SQL string", () => {
    const resp = makeResponse({ sql: "SELECT 1 AS x" });
    expect(formatSql(resp)).toBe("SELECT 1 AS x");
  });
});

// ---------------------------------------------------------------------------
// formatRaw
// ---------------------------------------------------------------------------

describe("formatRaw", () => {
  it("returns a JSON array of rows", () => {
    const resp = makeResponse({
      rows: [{ x: 1 }, { x: 2 }],
      rowCount: 2,
    });
    const parsed = JSON.parse(formatRaw(resp)) as Record<string, unknown>[];
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ x: 1 });
  });

  it("returns an empty array when no rows", () => {
    const parsed = JSON.parse(formatRaw(makeResponse())) as unknown[];
    expect(parsed).toEqual([]);
  });
});
