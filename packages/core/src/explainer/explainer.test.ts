import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import {
  EXPLAINER_SYSTEM_PROMPT,
  buildExplainerMessage,
  type ExplainerInput,
} from "./prompt.js";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

function makeInput(overrides: Partial<ExplainerInput> = {}): ExplainerInput {
  return {
    question: "What is the median household income in Providence County?",
    sql: "SELECT e.estimate FROM public.estimates e LIMIT 1",
    assumptions: ["Using variable_code B19013_001E"],
    displayHint: "big",
    fields: ["county_name", "estimate", "margin_error"],
    rows: [{ county_name: "Providence County", estimate: 78787, margin_error: 1722 }],
    rowCount: 1,
    truncated: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// EXPLAINER_SYSTEM_PROMPT
// ---------------------------------------------------------------------------

describe("EXPLAINER_SYSTEM_PROMPT", () => {
  it("is a non-empty string", () => {
    expect(typeof EXPLAINER_SYSTEM_PROMPT).toBe("string");
    expect(EXPLAINER_SYSTEM_PROMPT.length).toBeGreaterThan(100);
  });

  it("instructs direct answers (no 'Based on the data')", () => {
    expect(EXPLAINER_SYSTEM_PROMPT).toContain("DIRECTLY");
  });

  it("instructs not to repeat assumptions", () => {
    expect(EXPLAINER_SYSTEM_PROMPT).toContain("Do NOT list assumptions");
  });

  it("describes all five display hints", () => {
    expect(EXPLAINER_SYSTEM_PROMPT).toContain('"big"');
    expect(EXPLAINER_SYSTEM_PROMPT).toContain('"bar"');
    expect(EXPLAINER_SYSTEM_PROMPT).toContain('"statrow"');
    expect(EXPLAINER_SYSTEM_PROMPT).toContain('"grouped"');
    expect(EXPLAINER_SYSTEM_PROMPT).toContain('"table"');
  });

  it("specifies JSON output format", () => {
    expect(EXPLAINER_SYSTEM_PROMPT).toContain('"answer"');
    expect(EXPLAINER_SYSTEM_PROMPT).toContain("JSON");
  });
});

// ---------------------------------------------------------------------------
// buildExplainerMessage()
// ---------------------------------------------------------------------------

describe("buildExplainerMessage()", () => {
  it("includes the question", () => {
    const msg = buildExplainerMessage(makeInput());
    expect(msg).toContain("What is the median household income in Providence County?");
  });

  it("includes the display hint", () => {
    const msg = buildExplainerMessage(makeInput({ displayHint: "bar" }));
    expect(msg).toContain("bar");
  });

  it("includes column names", () => {
    const msg = buildExplainerMessage(makeInput());
    expect(msg).toContain("county_name, estimate, margin_error");
  });

  it("includes row count", () => {
    const msg = buildExplainerMessage(makeInput({ rowCount: 42 }));
    expect(msg).toContain("42");
  });

  it("notes truncation when applicable", () => {
    const msg = buildExplainerMessage(makeInput({ truncated: true }));
    expect(msg).toContain("(truncated)");
  });

  it("renders rows as a compact format", () => {
    const msg = buildExplainerMessage(makeInput());
    expect(msg).toContain("Row 1: Providence County | 78787 | 1722");
  });

  it("handles zero rows", () => {
    const msg = buildExplainerMessage(makeInput({ rows: [], rowCount: 0 }));
    expect(msg).toContain("(no rows returned)");
  });

  it("caps rows at 20 and shows overflow note", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      county_name: `County ${String(i)}`,
      estimate: i * 1000,
    }));
    const msg = buildExplainerMessage(
      makeInput({
        rows,
        rowCount: 30,
        fields: ["county_name", "estimate"],
      }),
    );
    // Should have Row 1 through Row 20 but not Row 21
    expect(msg).toContain("Row 20:");
    expect(msg).not.toContain("Row 21:");
    expect(msg).toContain("... and 10 more rows");
  });

  it("includes assumptions section with do-not-repeat warning", () => {
    const msg = buildExplainerMessage(makeInput());
    expect(msg).toContain("do NOT repeat");
    expect(msg).toContain("Using variable_code B19013_001E");
  });

  it("omits assumptions section when empty", () => {
    const msg = buildExplainerMessage(makeInput({ assumptions: [] }));
    expect(msg).not.toContain("Assumptions");
  });

  it("renders NULL for null/undefined values", () => {
    const msg = buildExplainerMessage(
      makeInput({
        rows: [{ county_name: null, estimate: undefined }],
        fields: ["county_name", "estimate"],
      }),
    );
    expect(msg).toContain("NULL | NULL");
  });
});

// ---------------------------------------------------------------------------
// createExplainer()
//
// Uses vi.mock() to replace the @mastra/core/agent module at the top level,
// since ESM namespace objects are not configurable (vi.spyOn doesn't work).
// The mockGenerate spy is swapped per-test to control the LLM response.
// ---------------------------------------------------------------------------

const mockGenerate = vi.fn();

vi.mock("@mastra/core/agent", () => ({
  Agent: class MockAgent {
    generate = mockGenerate;
  },
}));

describe("createExplainer()", () => {
  // Must import AFTER vi.mock() is hoisted
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  let createExplainer: typeof import("./index.js")["createExplainer"];

  beforeAll(async () => {
    const mod = await import("./index.js");
    createExplainer = mod.createExplainer;
  });

  afterEach(() => {
    mockGenerate.mockReset();
  });

  it("returns fallback answer for zero rows without calling LLM", async () => {
    const explainer = createExplainer();
    const answer = await explainer.explain(makeInput({ rows: [], rowCount: 0 }));

    expect(answer).toContain("No matching data");
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it("returns LLM-generated answer for non-empty results", async () => {
    mockGenerate.mockResolvedValue({
      object: {
        answer:
          "Providence County has a median household income of $78,787 (±$1,722).",
      },
    });

    const explainer = createExplainer();
    const answer = await explainer.explain(makeInput());

    expect(answer).toBe(
      "Providence County has a median household income of $78,787 (±$1,722).",
    );
  });

  it("returns fallback when LLM call throws", async () => {
    mockGenerate.mockRejectedValue(new Error("API timeout"));

    const explainer = createExplainer();
    const answer = await explainer.explain(makeInput());

    // Should gracefully degrade, not throw
    expect(answer).toContain("1 result");
  });

  it("returns fallback when LLM returns empty answer", async () => {
    mockGenerate.mockResolvedValue({
      object: { answer: "   " },
    });

    const explainer = createExplainer();
    const answer = await explainer.explain(makeInput());

    expect(answer).toContain("1 result");
  });
});
