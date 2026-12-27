/**
 * Grader unit tests — no DB or LLM calls.
 * All tests exercise grade() with mock QueryResponse objects.
 */

import { describe, it, expect } from "vitest";
import { grade, normalizeSql, collectSpotCheckSqls } from "./grader.js";
import type { orchestrator } from "@pgsage/core";

type QueryResponse = Awaited<
  ReturnType<ReturnType<typeof orchestrator.createAgent>["query"]>
>;
import type { EvalQuestion } from "./types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeResponse(
  overrides: Partial<QueryResponse> = {},
): QueryResponse {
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

function makeQuestion(
  validation: EvalQuestion["validation"],
): EvalQuestion {
  return {
    id: "test-01",
    question: "Test question?",
    category: "simple",
    variableCategories: ["income"],
    validation,
  };
}

const emptySpotCheck = new Map<string, Record<string, unknown>[]>();

// ---------------------------------------------------------------------------
// Error handling — agent threw
// ---------------------------------------------------------------------------

describe("grade — agent error", () => {
  it("returns error status when response is null", () => {
    const q = makeQuestion({ type: "sql_executes" });
    const result = grade(q, null, "Something went wrong", emptySpotCheck);
    expect(result.status).toBe("error");
    expect(result.details).toContain("Something went wrong");
  });

  it("uses fallback message when error is null", () => {
    const q = makeQuestion({ type: "sql_executes" });
    const result = grade(q, null, null, emptySpotCheck);
    expect(result.status).toBe("error");
    expect(result.details).toContain("unknown error");
  });
});

// ---------------------------------------------------------------------------
// sql_executes
// ---------------------------------------------------------------------------

describe("grade — sql_executes", () => {
  it("passes when a response is returned", () => {
    const q = makeQuestion({ type: "sql_executes" });
    const result = grade(q, makeResponse(), null, emptySpotCheck);
    expect(result.status).toBe("pass");
  });
});

// ---------------------------------------------------------------------------
// row_count
// ---------------------------------------------------------------------------

describe("grade — row_count", () => {
  it("passes when count equals min", () => {
    const q = makeQuestion({ type: "row_count", min: 5 });
    const r = grade(q, makeResponse({ rowCount: 5 }), null, emptySpotCheck);
    expect(r.status).toBe("pass");
  });

  it("passes when count exceeds min with no max", () => {
    const q = makeQuestion({ type: "row_count", min: 5 });
    const r = grade(q, makeResponse({ rowCount: 100 }), null, emptySpotCheck);
    expect(r.status).toBe("pass");
  });

  it("fails when count is below min", () => {
    const q = makeQuestion({ type: "row_count", min: 5 });
    const r = grade(q, makeResponse({ rowCount: 3 }), null, emptySpotCheck);
    expect(r.status).toBe("fail");
    expect(r.details).toContain("3");
  });

  it("passes when count is within [min, max]", () => {
    const q = makeQuestion({ type: "row_count", min: 5, max: 10 });
    const r = grade(q, makeResponse({ rowCount: 7 }), null, emptySpotCheck);
    expect(r.status).toBe("pass");
  });

  it("fails when count exceeds max", () => {
    const q = makeQuestion({ type: "row_count", min: 5, max: 10 });
    const r = grade(q, makeResponse({ rowCount: 11 }), null, emptySpotCheck);
    expect(r.status).toBe("fail");
    expect(r.details).toContain("11");
  });

  it("passes when count equals max", () => {
    const q = makeQuestion({ type: "row_count", min: 5, max: 10 });
    const r = grade(q, makeResponse({ rowCount: 10 }), null, emptySpotCheck);
    expect(r.status).toBe("pass");
  });
});

// ---------------------------------------------------------------------------
// contains_value
// ---------------------------------------------------------------------------

describe("grade — contains_value (eq)", () => {
  const row = { estimate: "78787" };

  it("passes when value matches exactly", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "estimate",
      operator: "eq",
      value: 78787,
    });
    const r = grade(
      q,
      makeResponse({ rows: [row], rowCount: 1 }),
      null,
      emptySpotCheck,
    );
    expect(r.status).toBe("pass");
  });

  it("passes within tolerance", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "estimate",
      operator: "eq",
      value: 79000,
      tolerance: 500,
    });
    const r = grade(
      q,
      makeResponse({ rows: [row], rowCount: 1 }),
      null,
      emptySpotCheck,
    );
    expect(r.status).toBe("pass");
  });

  it("fails outside tolerance", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "estimate",
      operator: "eq",
      value: 90000,
      tolerance: 500,
    });
    const r = grade(
      q,
      makeResponse({ rows: [row], rowCount: 1 }),
      null,
      emptySpotCheck,
    );
    expect(r.status).toBe("fail");
  });

  it("fails when no rows returned", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "estimate",
      operator: "eq",
      value: 78787,
    });
    const r = grade(q, makeResponse(), null, emptySpotCheck);
    expect(r.status).toBe("fail");
    expect(r.details).toContain("No rows");
  });

  it("fails when field is missing from result", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "nonexistent_field",
      operator: "eq",
      value: 78787,
    });
    const r = grade(
      q,
      makeResponse({ rows: [row], rowCount: 1 }),
      null,
      emptySpotCheck,
    );
    expect(r.status).toBe("fail");
    expect(r.details).toContain("nonexistent_field");
  });
});

describe("grade — contains_value (gte/lte/between)", () => {
  const row = { value: "100" };
  const resp = makeResponse({ rows: [row], rowCount: 1 });

  it("gte passes when actual >= threshold", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "value",
      operator: "gte",
      value: 100,
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("pass");
  });

  it("gte fails when actual < threshold", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "value",
      operator: "gte",
      value: 101,
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("fail");
  });

  it("lte passes when actual <= threshold", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "value",
      operator: "lte",
      value: 100,
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("pass");
  });

  it("lte fails when actual > threshold", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "value",
      operator: "lte",
      value: 99,
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("fail");
  });

  it("between passes when within range", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "value",
      operator: "between",
      value: null,
      range: [90, 110],
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("pass");
  });

  it("between fails when outside range", () => {
    const q = makeQuestion({
      type: "contains_value",
      field: "value",
      operator: "between",
      value: null,
      range: [110, 120],
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("fail");
  });
});

// ---------------------------------------------------------------------------
// spot_check
// ---------------------------------------------------------------------------

describe("grade — spot_check", () => {
  const spotSql = "SELECT estimate FROM public.estimates WHERE geo_id = '44'";
  const normalised = normalizeSql(spotSql);

  it("passes when agent matches ground truth (numeric)", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["estimate"],
      tolerance: 500,
    });
    const spotMap = new Map([[normalised, [{ estimate: "78787" }]]]);
    const resp = makeResponse({ rows: [{ estimate: "78500" }], rowCount: 1 });
    expect(grade(q, resp, null, spotMap).status).toBe("pass");
  });

  it("fails when agent value deviates beyond tolerance", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["estimate"],
      tolerance: 100,
    });
    const spotMap = new Map([[normalised, [{ estimate: "78787" }]]]);
    const resp = makeResponse({ rows: [{ estimate: "50000" }], rowCount: 1 });
    expect(grade(q, resp, null, spotMap).status).toBe("fail");
  });

  it("passes string comparison case-insensitively", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["county_name"],
    });
    const spotMap = new Map([
      [normalised, [{ county_name: "Providence County" }]],
    ]);
    const resp = makeResponse({
      rows: [{ county_name: "providence county" }],
      rowCount: 1,
    });
    expect(grade(q, resp, null, spotMap).status).toBe("pass");
  });

  it("fails when string fields differ", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["county_name"],
    });
    const spotMap = new Map([
      [normalised, [{ county_name: "Providence County" }]],
    ]);
    const resp = makeResponse({
      rows: [{ county_name: "Kent County" }],
      rowCount: 1,
    });
    expect(grade(q, resp, null, spotMap).status).toBe("fail");
  });

  describe("multi-row ground truth", () => {
    const truth = [
      { state_name: "Maryland" },
      { state_name: "Massachusetts" },
      { state_name: "New Jersey" },
    ];
    const spotMap = new Map([[normalised, truth]]);
    const rows = (...names: string[]) => names.map((state_name) => ({ state_name }));

    it("passes when every ground-truth row matches in order", () => {
      const q = makeQuestion({ type: "spot_check", sql: spotSql, compareFields: ["state_name"] });
      const resp = makeResponse({
        rows: rows("Maryland", "Massachusetts", "New Jersey"),
        rowCount: 3,
      });
      expect(grade(q, resp, null, spotMap).status).toBe("pass");
    });

    it("fails when only the first row matches", () => {
      const q = makeQuestion({ type: "spot_check", sql: spotSql, compareFields: ["state_name"] });
      const resp = makeResponse({ rows: rows("Maryland", "Hawaii", "New Jersey"), rowCount: 3 });
      const result = grade(q, resp, null, spotMap);
      expect(result.status).toBe("fail");
      expect(result.details).toMatch(/row 2/i);
    });

    it("fails when rows are in the wrong order", () => {
      const q = makeQuestion({ type: "spot_check", sql: spotSql, compareFields: ["state_name"] });
      const resp = makeResponse({
        rows: rows("Massachusetts", "Maryland", "New Jersey"),
        rowCount: 3,
      });
      expect(grade(q, resp, null, spotMap).status).toBe("fail");
    });

    it("fails when the agent returned fewer rows than the ground truth", () => {
      const q = makeQuestion({ type: "spot_check", sql: spotSql, compareFields: ["state_name"] });
      const resp = makeResponse({ rows: rows("Maryland", "Massachusetts"), rowCount: 2 });
      const result = grade(q, resp, null, spotMap);
      expect(result.status).toBe("fail");
      expect(result.details).toMatch(/2 rows.*3/);
    });

    it("passes in any order when ordered is false", () => {
      const q = makeQuestion({
        type: "spot_check",
        sql: spotSql,
        compareFields: ["state_name"],
        ordered: false,
      });
      const resp = makeResponse({
        rows: rows("New Jersey", "Maryland", "Massachusetts"),
        rowCount: 3,
      });
      expect(grade(q, resp, null, spotMap).status).toBe("pass");
    });

    it("fails unordered matching when a ground-truth row is missing", () => {
      const q = makeQuestion({
        type: "spot_check",
        sql: spotSql,
        compareFields: ["state_name"],
        ordered: false,
      });
      const resp = makeResponse({
        rows: rows("New Jersey", "Maryland", "Hawaii"),
        rowCount: 3,
      });
      const result = grade(q, resp, null, spotMap);
      expect(result.status).toBe("fail");
      expect(result.details).toMatch(/Massachusetts/);
    });

    it("does not let one agent row satisfy two ground-truth rows when unordered", () => {
      const q = makeQuestion({
        type: "spot_check",
        sql: spotSql,
        compareFields: ["state_name"],
        ordered: false,
      });
      const dupTruth = new Map([[normalised, rows("Maryland", "Maryland")]]);
      const resp = makeResponse({ rows: rows("Maryland", "Ohio"), rowCount: 2 });
      expect(grade(q, resp, null, dupTruth).status).toBe("fail");
    });
  });

  it("returns error when spot-check rows not pre-fetched", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["estimate"],
    });
    const resp = makeResponse({ rows: [{ estimate: "78787" }], rowCount: 1 });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("error");
  });

  it("returns error when spot-check SQL returned 0 rows", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["estimate"],
    });
    const spotMap = new Map([[normalised, []]]);
    const resp = makeResponse({ rows: [{ estimate: "78787" }], rowCount: 1 });
    expect(grade(q, resp, null, spotMap).status).toBe("error");
  });

  it("fails when agent returned 0 rows", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["estimate"],
    });
    const spotMap = new Map([[normalised, [{ estimate: "78787" }]]]);
    expect(grade(q, makeResponse(), null, spotMap).status).toBe("fail");
  });

  it("passes via numeric fallback when agent aliases estimate to a descriptive name", () => {
    // Strategy 3: field="estimate" falls back to first numeric column in agent row
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["estimate"],
    });
    const spotMap = new Map([[normalised, [{ estimate: "78787" }]]]);
    // Agent aliased e.estimate AS income — values match, should pass
    const resp = makeResponse({ rows: [{ income: "78787" }], rowCount: 1 });
    expect(grade(q, resp, null, spotMap).status).toBe("pass");
  });

  it("fails when agent result has no numeric columns at all for estimate fallback", () => {
    const q = makeQuestion({
      type: "spot_check",
      sql: spotSql,
      compareFields: ["estimate"],
    });
    const spotMap = new Map([[normalised, [{ estimate: "78787" }]]]);
    // Agent row has no numeric columns — all strategies fail
    const resp = makeResponse({ rows: [{ name: "no numbers here" }], rowCount: 1 });
    expect(grade(q, resp, null, spotMap).status).toBe("fail");
  });
});

// ---------------------------------------------------------------------------
// assumptions_present
// ---------------------------------------------------------------------------

describe("grade — assumptions_present", () => {
  it("passes when minCount assumptions exist", () => {
    const q = makeQuestion({
      type: "assumptions_present",
      minCount: 1,
    });
    const resp = makeResponse({
      assumptions: ["Interpreting 'rich' as top income quartile."],
      rowCount: 5,
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("pass");
  });

  it("fails when no assumptions surfaced", () => {
    const q = makeQuestion({
      type: "assumptions_present",
      minCount: 1,
    });
    expect(grade(q, makeResponse(), null, emptySpotCheck).status).toBe("fail");
  });

  it("fails when fewer than minCount assumptions", () => {
    const q = makeQuestion({
      type: "assumptions_present",
      minCount: 2,
    });
    const resp = makeResponse({
      assumptions: ["One assumption."],
      rowCount: 5,
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("fail");
  });

  it("uses default minCount of 1 when not specified", () => {
    const q = makeQuestion({ type: "assumptions_present" });
    const resp = makeResponse({
      assumptions: ["One assumption."],
      rowCount: 5,
    });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("pass");
  });
});

// ---------------------------------------------------------------------------
// compound
// ---------------------------------------------------------------------------

describe("grade — compound", () => {
  it("passes when all sub-checks pass", () => {
    const q = makeQuestion({
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 1 },
      ],
    });
    const resp = makeResponse({ rows: [{ x: 1 }], rowCount: 1 });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("pass");
  });

  it("fails when any sub-check fails", () => {
    const q = makeQuestion({
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "row_count", min: 10 }, // will fail — 0 rows
      ],
    });
    expect(grade(q, makeResponse(), null, emptySpotCheck).status).toBe("fail");
  });

  it("reports error status when sub-check is an error", () => {
    const spotSql = "SELECT 1";
    const q = makeQuestion({
      type: "compound",
      checks: [
        { type: "sql_executes" },
        { type: "spot_check", sql: spotSql, compareFields: ["x"] }, // no pre-fetched rows
      ],
    });
    const resp = makeResponse({ rows: [{ x: 1 }], rowCount: 1 });
    expect(grade(q, resp, null, emptySpotCheck).status).toBe("error");
  });

  it("details include all failing sub-check messages", () => {
    const q = makeQuestion({
      type: "compound",
      checks: [
        { type: "row_count", min: 10 },
        { type: "assumptions_present", minCount: 2 },
      ],
    });
    const r = grade(q, makeResponse(), null, emptySpotCheck);
    expect(r.details).toContain("row");
    expect(r.details).toContain("assumption");
  });
});

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

describe("normalizeSql", () => {
  it("collapses multiple spaces and trims", () => {
    expect(normalizeSql("  SELECT   1  ")).toBe("SELECT 1");
  });

  it("collapses newlines and tabs", () => {
    expect(normalizeSql("SELECT\n  *\n  FROM\t foo")).toBe(
      "SELECT * FROM foo",
    );
  });
});

describe("collectSpotCheckSqls", () => {
  it("returns empty for non-spot-check validations", () => {
    expect(collectSpotCheckSqls({ type: "sql_executes" })).toEqual([]);
    expect(collectSpotCheckSqls({ type: "row_count", min: 1 })).toEqual([]);
  });

  it("returns normalised SQL for spot_check", () => {
    const sql = "  SELECT  1  ";
    const result = collectSpotCheckSqls({
      type: "spot_check",
      sql,
      compareFields: ["x"],
    });
    expect(result).toEqual([normalizeSql(sql)]);
  });

  it("recurses into compound checks", () => {
    const sql1 = "SELECT 1";
    const sql2 = "SELECT 2";
    const result = collectSpotCheckSqls({
      type: "compound",
      checks: [
        { type: "spot_check", sql: sql1, compareFields: ["x"] },
        { type: "sql_executes" },
        { type: "spot_check", sql: sql2, compareFields: ["y"] },
      ],
    });
    expect(result).toEqual([normalizeSql(sql1), normalizeSql(sql2)]);
  });
});
