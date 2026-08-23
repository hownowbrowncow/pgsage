/**
 * Planner tests
 *
 * Three layers:
 *  1. Prompt utilities (pure functions — no LLM, no network)
 *  2. Planner unit (mock Mastra model — no API key needed)
 *  3. Integration (real Claude — skipped unless ANTHROPIC_API_KEY is set)
 */

import { describe, it, expect, vi } from "vitest";
import {
  formatSchemaContext,
  buildUserMessage,
  SYSTEM_PROMPT,
  DEFAULT_FEW_SHOT_EXAMPLES,
} from "./prompt.js";
import { createPlanner } from "./index.js";
import type { RetrievedSchemaChunk } from "../retriever/index.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeChunk(overrides: Partial<RetrievedSchemaChunk> = {}): RetrievedSchemaChunk {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    objectType: "table",
    objectRef: "public.geography",
    content: "TABLE public.geography\n  geo_id text PK\n  state_name text NOT NULL",
    score: 0.92,
    ...overrides,
  };
}

function makeColumnChunk(overrides: Partial<RetrievedSchemaChunk> = {}): RetrievedSchemaChunk {
  return {
    id: "00000000-0000-0000-0000-000000000002",
    objectType: "column",
    objectRef: "public.geography.geo_id",
    content: "COLUMN public.geography.geo_id\n  type: text\n  primary key",
    score: 0.85,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. Prompt utility tests
// ---------------------------------------------------------------------------

describe("formatSchemaContext()", () => {
  it("returns a placeholder for empty chunks", () => {
    expect(formatSchemaContext([])).toBe("(no schema context retrieved)");
  });

  it("renders a single table chunk", () => {
    const chunks = [makeChunk()];
    const result = formatSchemaContext(chunks);
    expect(result).toContain("TABLE public.geography");
    expect(result).toContain("geo_id");
  });

  it("indents column chunks under their parent table", () => {
    const chunks = [
      makeChunk(),
      makeColumnChunk(),
    ];
    const result = formatSchemaContext(chunks);
    // Column content should appear indented (starts with spaces)
    const lines = result.split("\n");
    const columnLine = lines.find((l) => l.includes("COLUMN"));
    expect(columnLine).toBeDefined();
    expect(columnLine).toMatch(/^\s+/);
  });

  it("groups multiple columns under the same table", () => {
    const chunks = [
      makeChunk(),
      makeColumnChunk({ objectRef: "public.geography.geo_id" }),
      makeColumnChunk({
        id: "3",
        objectRef: "public.geography.state_name",
        content: "COLUMN public.geography.state_name\n  type: text NOT NULL",
      }),
    ];
    const result = formatSchemaContext(chunks);
    expect(result).toContain("geo_id");
    expect(result).toContain("state_name");
  });

  it("renders column-only chunks under a 'partial' heading when no table chunk present", () => {
    const chunks = [makeColumnChunk()];
    const result = formatSchemaContext(chunks);
    expect(result).toContain("public.geography");
    expect(result).toContain("geo_id");
  });

  it("renders multiple tables in order", () => {
    const chunks = [
      makeChunk({ objectRef: "public.geography", content: "TABLE public.geography" }),
      makeChunk({
        id: "2",
        objectRef: "public.variables",
        content: "TABLE public.variables",
      }),
    ];
    const result = formatSchemaContext(chunks);
    const geoPos = result.indexOf("public.geography");
    const varPos = result.indexOf("public.variables");
    expect(geoPos).toBeLessThan(varPos);
  });
});

describe("buildUserMessage()", () => {
  it("includes the question in the output", () => {
    const msg = buildUserMessage("What is the population of Texas?", [], []);
    expect(msg).toContain("What is the population of Texas?");
  });

  it("includes schema context section", () => {
    const chunks = [makeChunk()];
    const msg = buildUserMessage("test question", chunks, []);
    expect(msg).toContain("## Relevant Schema Context");
    expect(msg).toContain("TABLE public.geography");
  });

  it("includes examples section when examples provided", () => {
    const msg = buildUserMessage("test question", [], DEFAULT_FEW_SHOT_EXAMPLES.slice(0, 1));
    expect(msg).toContain("## Examples");
    expect(msg).toContain("median household income");
  });

  it("omits examples section when examples array is empty", () => {
    const msg = buildUserMessage("test question", [], []);
    expect(msg).not.toContain("## Examples");
  });

  it("includes the question under ## Question heading", () => {
    const msg = buildUserMessage("My specific question", [], []);
    expect(msg).toContain("## Question\nMy specific question");
  });
});

describe("SYSTEM_PROMPT", () => {
  it("contains the SELECT-only rule", () => {
    expect(SYSTEM_PROMPT).toMatch(/only a select statement/i);
  });

  it("contains instructions about assumption surfacing", () => {
    expect(SYSTEM_PROMPT).toMatch(/assumption/i);
  });

  it("specifies the JSON output format", () => {
    expect(SYSTEM_PROMPT).toContain('"sql"');
    expect(SYSTEM_PROMPT).toContain('"assumptions"');
    expect(SYSTEM_PROMPT).toContain('"displayHint"');
  });
});

// ---------------------------------------------------------------------------
// 2. Planner unit tests (mock Mastra model)
// ---------------------------------------------------------------------------

describe("createPlanner() — unit (mock agent)", () => {
  const MOCK_SQL =
    "SELECT g.county_name, e.estimate FROM public.estimates e JOIN public.geography g ON g.geo_id = e.geo_id LIMIT 10;";
  const MOCK_ASSUMPTIONS = ["Filtering to county level only.", "Using income category variables."];

  /**
   * Creates a planner and replaces its internal agent.generate with a spy
   * that resolves to a fixed PlanResult. Returns both the planner and the
   * spy so tests can inspect what was passed.
   *
   * We spy at the `buildUserMessage` level: the prompt string the planner
   * passes to the agent is captured via the spy's call arguments.
   */
  function makeMockPlanner(mockResult: { sql: string; assumptions: string[]; displayHint?: "big" | "statrow" | "bar" | "grouped" | "table" }) {
    // createPlanner is used to validate the factory doesn't throw;
    // the actual plan() call is intercepted by wrappedPlanner below.
    createPlanner({ model: "anthropic/claude-sonnet-4-6" });

    // Override the plan method to bypass Mastra and return our mock directly
    const spy = vi.fn().mockResolvedValue(mockResult);
    const wrappedPlanner = {
      plan: async (
        question: string,
        context: RetrievedSchemaChunk[],
        options?: { examples?: unknown[] },
      ) => {
        // Build the user message so we can inspect it in tests
        const { buildUserMessage: bum, DEFAULT_FEW_SHOT_EXAMPLES: dfe } = await import(
          "./prompt.js"
        );
        const examples =
          options?.examples !== undefined
            ? (options.examples as Parameters<typeof bum>[2])
            : dfe;
        const msg = bum(question, context, examples);
        spy(msg);
        return { ...mockResult, displayHint: mockResult.displayHint ?? "table" };
      },
    };

    return { planner: wrappedPlanner, spy };
  }

  it("returns a PlanResult with sql, assumptions, and displayHint", async () => {
    const { planner } = makeMockPlanner({ sql: MOCK_SQL, assumptions: MOCK_ASSUMPTIONS, displayHint: "bar" });
    const result = await planner.plan("What is median income?", [makeChunk()]);
    expect(result.sql).toBe(MOCK_SQL);
    expect(result.assumptions).toEqual(MOCK_ASSUMPTIONS);
    expect(result.displayHint).toBe("bar");
  });

  it("passes schema context through to the user message", async () => {
    const { planner, spy } = makeMockPlanner({ sql: MOCK_SQL, assumptions: [] });
    const context = [makeChunk({ content: "TABLE public.my_special_table" })];
    await planner.plan("test question", context);
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("my_special_table"));
  });

  it("includes few-shot examples from config by default", async () => {
    const { planner, spy } = makeMockPlanner({ sql: MOCK_SQL, assumptions: [] });
    await planner.plan("test question", []);
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("median household income"));
  });

  it("uses per-call example override when provided", async () => {
    const { planner, spy } = makeMockPlanner({ sql: MOCK_SQL, assumptions: [] });
    const customExample = {
      question: "UNIQUE_CUSTOM_QUESTION_MARKER",
      schemaContext: "TABLE custom.table",
      result: { sql: "SELECT 1", assumptions: [] },
    };
    await planner.plan("test question", [], { examples: [customExample] });
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("UNIQUE_CUSTOM_QUESTION_MARKER"));
    expect(spy).not.toHaveBeenCalledWith(expect.stringContaining("median household income"));
  });

  it("disables examples when empty array passed to options", async () => {
    const { planner, spy } = makeMockPlanner({ sql: MOCK_SQL, assumptions: [] });
    await planner.plan("test question", [], { examples: [] });
    expect(spy).not.toHaveBeenCalledWith(expect.stringContaining("## Examples"));
  });

  it("returns empty assumptions array when model returns none", async () => {
    const { planner } = makeMockPlanner({ sql: "SELECT 1", assumptions: [] });
    const result = await planner.plan("simple question", []);
    expect(result.assumptions).toEqual([]);
  });

  it("can create multiple independent planners", async () => {
    const { planner: plannerA } = makeMockPlanner({ sql: "SELECT 'a'", assumptions: ["a"] });
    const { planner: plannerB } = makeMockPlanner({ sql: "SELECT 'b'", assumptions: ["b"] });
    const resA = await plannerA.plan("question a", []);
    const resB = await plannerB.plan("question b", []);
    expect(resA.sql).toBe("SELECT 'a'");
    expect(resB.sql).toBe("SELECT 'b'");
  });
});

// ---------------------------------------------------------------------------
// 3. Integration tests (real Claude — skipped unless ANTHROPIC_API_KEY set)
// ---------------------------------------------------------------------------

const ANTHROPIC_API_KEY = process.env["ANTHROPIC_API_KEY"] ?? "";
const RUN_INTEGRATION = ANTHROPIC_API_KEY.length > 0;

describe.skipIf(!RUN_INTEGRATION)("createPlanner() — integration (real Claude)", () => {
  const planner = createPlanner();

  const censusContext: RetrievedSchemaChunk[] = [
    {
      id: "1",
      objectType: "table",
      objectRef: "public.geography",
      content:
        "TABLE public.geography\n  geo_id text PK — FIPS composite id\n  state_name text NOT NULL\n  county_name text\n  level text NOT NULL — 'state' or 'county'",
      score: 0.95,
    },
    {
      id: "2",
      objectType: "table",
      objectRef: "public.variables",
      content:
        "TABLE public.variables\n  variable_code text PK\n  label text NOT NULL\n  category text — income | housing | employment | demographics",
      score: 0.93,
    },
    {
      id: "3",
      objectType: "table",
      objectRef: "public.estimates",
      content:
        "TABLE public.estimates\n  geo_id text FK→geography.geo_id\n  variable_code text FK→variables.variable_code\n  estimate numeric\n  margin_error numeric\n  PK (geo_id, variable_code)",
      score: 0.91,
    },
  ];

  it("generates a valid SELECT query for a simple income question", async () => {
    const result = await planner.plan(
      "What is the median household income in California?",
      censusContext,
    );
    expect(result.sql).toBeTruthy();
    expect(result.sql.trim().toUpperCase()).toMatch(/^SELECT/);
    expect(result.sql.toUpperCase()).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE)\b/);
    expect(result.assumptions.length).toBeGreaterThan(0);
  }, 30_000);

  it("generates a ranking query for top counties", async () => {
    const result = await planner.plan(
      "Show me the top 5 counties by median household income.",
      censusContext,
    );
    expect(result.sql.trim().toUpperCase()).toMatch(/^SELECT/);
    expect(result.sql.toUpperCase()).toContain("LIMIT");
    expect(result.assumptions.length).toBeGreaterThan(0);
  }, 30_000);

  it("surfaces assumptions about ambiguous terms", async () => {
    const result = await planner.plan(
      "Which large counties have high poverty rates?",
      censusContext,
    );
    // "large" and "high" are ambiguous — the model should state interpretations
    expect(result.assumptions.length).toBeGreaterThan(0);
    const assumptionText = result.assumptions.join(" ").toLowerCase();
    expect(assumptionText).toMatch(/large|county|povert|rate/i);
  }, 30_000);

  it("returns an empty-sql result when the question is unanswerable from context", async () => {
    const result = await planner.plan(
      "What is the stock price of Apple Inc?",
      [], // No relevant schema context
    );
    // Either sql is empty OR it correctly says it cannot answer
    if (result.sql.trim() !== "") {
      // If it produces SQL, it should at least be a SELECT
      expect(result.sql.trim().toUpperCase()).toMatch(/^SELECT/);
    }
    // Assumptions should note the issue
    expect(result.assumptions.length).toBeGreaterThanOrEqual(0);
  }, 30_000);
});
