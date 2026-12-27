import { describe, it, expect, vi } from "vitest";
import { createCorrector, isLikelyZeroRowBug } from "./index.js";
import type { Planner, PlanResult } from "../planner/index.js";
import type { RetrievedSchemaChunk } from "../retriever/index.js";
import type { ExecutionResult } from "../executor/index.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NO_CONTEXT: RetrievedSchemaChunk[] = [];

function makePlan(sql: string, assumptions: string[] = []): PlanResult {
  return { sql, assumptions, displayHint: "table" };
}

function makeExecResult(rowCount: number): ExecutionResult {
  return {
    rows: Array.from({ length: rowCount }, (_, i) => ({ id: i })),
    rowCount,
    fields: ["id"],
    truncated: false,
  };
}

/** Planner mock that returns plans from a pre-defined sequence. */
function makePlanner(plans: PlanResult[]): { planner: Planner; planSpy: ReturnType<typeof vi.fn> } {
  let callCount = 0;
  const planSpy = vi.fn(() => {
    const plan = plans[callCount] ?? plans[plans.length - 1]!;
    callCount++;
    return Promise.resolve(plan);
  });
  return { planner: { plan: planSpy }, planSpy };
}

// ---------------------------------------------------------------------------
// isLikelyZeroRowBug() — zero-row heuristic tests
// ---------------------------------------------------------------------------

describe("isLikelyZeroRowBug()", () => {
  it("returns true for a SELECT with no WHERE clause", () => {
    expect(isLikelyZeroRowBug("SELECT * FROM public.estimates")).toBe(true);
  });

  it("returns true for an aggregation with no WHERE clause", () => {
    expect(
      isLikelyZeroRowBug("SELECT COUNT(*), AVG(estimate) FROM public.estimates"),
    ).toBe(true);
  });

  it("returns false for a SELECT with a WHERE clause", () => {
    expect(
      isLikelyZeroRowBug(
        "SELECT * FROM public.estimates WHERE county_name = 'Providence County'",
      ),
    ).toBe(false);
  });

  it("returns false for invalid SQL (conservative)", () => {
    expect(isLikelyZeroRowBug("NOT VALID SQL")).toBe(false);
  });

  it("returns false for an empty string (conservative)", () => {
    expect(isLikelyZeroRowBug("")).toBe(false);
  });

  it("returns true for a WITH query whose inner SELECT has no WHERE", () => {
    expect(
      isLikelyZeroRowBug(
        "WITH t AS (SELECT 1 AS n) SELECT * FROM t",
      ),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// createCorrector() — retry loop tests
// ---------------------------------------------------------------------------

describe("createCorrector()", () => {
  it("returns the initial plan immediately on first-attempt success", async () => {
    const initialPlan = makePlan("SELECT 1");
    const { planner } = makePlanner([initialPlan]);
    const corrector = createCorrector({ planner });

    const execResult = makeExecResult(5);
    const execute = vi.fn().mockResolvedValue(execResult);
    const result = await corrector.correct("test q", NO_CONTEXT, initialPlan, execute);

    expect(result.plan.sql).toBe("SELECT 1");
    expect(result.attempts).toHaveLength(0);
    expect(result.exhausted).toBe(false);
    expect(result.result).toBe(execResult);
    expect(execute).toHaveBeenCalledOnce();
  });

  it("re-plans on execution error and returns corrected plan on second attempt", async () => {
    const initialPlan = makePlan("SELECT bad FROM nonexistent");
    const correctedPlan = makePlan("SELECT id FROM public.estimates");
    const { planner } = makePlanner([correctedPlan]);

    const corrector = createCorrector({ planner });
    let execCallCount = 0;
    const execute = vi.fn(() => {
      execCallCount++;
      if (execCallCount === 1) return Promise.reject(new Error("relation does not exist"));
      return Promise.resolve(makeExecResult(10));
    });

    const result = await corrector.correct("test q", NO_CONTEXT, initialPlan, execute);

    expect(result.plan.sql).toBe("SELECT id FROM public.estimates");
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]!.sql).toBe("SELECT bad FROM nonexistent");
    expect(result.attempts[0]!.error).toContain("relation does not exist");
    expect(result.exhausted).toBe(false);
  });

  it("passes errorContext to the planner on retry", async () => {
    const initialPlan = makePlan("SELECT oops FROM nowhere");
    const correctedPlan = makePlan("SELECT 1");
    const { planner, planSpy } = makePlanner([correctedPlan]);

    const corrector = createCorrector({ planner });
    const execute = vi.fn()
      .mockRejectedValueOnce(new Error("column does not exist"))
      .mockResolvedValue(makeExecResult(1));

    await corrector.correct("test q", NO_CONTEXT, initialPlan, execute);

    const expectedOptions: unknown = expect.objectContaining({
      errorContext: expect.arrayContaining([
        expect.objectContaining({ sql: "SELECT oops FROM nowhere" }),
      ]) as unknown,
    });
    expect(planSpy).toHaveBeenCalledWith("test q", NO_CONTEXT, expectedOptions);
  });

  it("exhausts retries and returns exhausted=true after maxRetries failures", async () => {
    const initialPlan = makePlan("SELECT bad");
    const badPlan = makePlan("SELECT still_bad");
    const { planner } = makePlanner([badPlan, badPlan, badPlan]);

    const corrector = createCorrector({ planner, maxRetries: 3 });
    const execute = vi.fn().mockRejectedValue(new Error("always fails"));

    const result = await corrector.correct("test q", NO_CONTEXT, initialPlan, execute);

    expect(result.exhausted).toBe(true);
    // 1 initial + 3 retries = 4 execute calls, 4 attempts recorded
    expect(result.attempts).toHaveLength(4);
  });

  it("retries on zero-row result when isLikelyZeroRowBug is true (no WHERE)", async () => {
    const initialPlan = makePlan("SELECT * FROM public.estimates");
    const correctedPlan = makePlan("SELECT * FROM public.estimates WHERE state_code = 'RI'");
    const { planner } = makePlanner([correctedPlan]);

    const corrector = createCorrector({ planner });
    let execCallCount = 0;
    const execute = vi.fn(() => {
      execCallCount++;
      if (execCallCount === 1) return Promise.resolve(makeExecResult(0)); // triggers heuristic
      return Promise.resolve(makeExecResult(5));
    });

    const result = await corrector.correct("test q", NO_CONTEXT, initialPlan, execute);

    expect(result.plan.sql).toContain("WHERE");
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]!.error).toContain("0 rows");
    expect(result.exhausted).toBe(false);
  });

  it("does NOT retry zero-row result when query has a WHERE clause", async () => {
    const initialPlan = makePlan(
      "SELECT * FROM public.estimates WHERE county_name = 'Made Up County'",
    );
    const { planner, planSpy } = makePlanner([]);

    const corrector = createCorrector({ planner });
    const execute = vi.fn().mockResolvedValue(makeExecResult(0));

    const result = await corrector.correct("test q", NO_CONTEXT, initialPlan, execute);

    expect(result.exhausted).toBe(false);
    expect(result.attempts).toHaveLength(0);
    expect(planSpy).not.toHaveBeenCalled();
  });

  it("accumulates all prior attempts across multiple failures", async () => {
    const plans = [
      makePlan("SELECT bad1"),
      makePlan("SELECT bad2"),
      makePlan("SELECT good"),
    ];
    const { planner } = makePlanner([plans[1]!, plans[2]!]);
    const corrector = createCorrector({ planner, maxRetries: 3 });

    let execCallCount = 0;
    const execute = vi.fn(() => {
      execCallCount++;
      if (execCallCount < 3) return Promise.reject(new Error(`fail ${execCallCount}`));
      return Promise.resolve(makeExecResult(1));
    });

    const result = await corrector.correct("test q", NO_CONTEXT, plans[0]!, execute);

    expect(result.exhausted).toBe(false);
    expect(result.plan.sql).toBe("SELECT good");
    expect(result.attempts).toHaveLength(2);
    expect(result.attempts[0]!.sql).toBe("SELECT bad1");
    expect(result.attempts[1]!.sql).toBe("SELECT bad2");
  });
});

// ---------------------------------------------------------------------------
// buildUserMessage() — errorContext prompt rendering
// ---------------------------------------------------------------------------

describe("buildUserMessage() with errorContext", () => {
  it("includes Prior Attempts section when errorContext is provided", async () => {
    const { buildUserMessage } = await import("../planner/prompt.js");
    const msg = buildUserMessage("test question", [], [], [
      { sql: "SELECT bad", error: "relation does not exist" },
    ]);
    expect(msg).toContain("## Prior Attempts (Failed)");
    expect(msg).toContain("SELECT bad");
    expect(msg).toContain("relation does not exist");
  });

  it("omits Prior Attempts section when errorContext is empty", async () => {
    const { buildUserMessage } = await import("../planner/prompt.js");
    const msg = buildUserMessage("test question", [], [], []);
    expect(msg).not.toContain("## Prior Attempts");
  });

  it("omits Prior Attempts section when errorContext is undefined", async () => {
    const { buildUserMessage } = await import("../planner/prompt.js");
    const msg = buildUserMessage("test question", [], []);
    expect(msg).not.toContain("## Prior Attempts");
  });

  it("numbers multiple attempts correctly", async () => {
    const { buildUserMessage } = await import("../planner/prompt.js");
    const msg = buildUserMessage("test question", [], [], [
      { sql: "SELECT a", error: "error one" },
      { sql: "SELECT b", error: "error two" },
    ]);
    expect(msg).toContain("### Attempt 1");
    expect(msg).toContain("### Attempt 2");
    expect(msg).toContain("SELECT a");
    expect(msg).toContain("SELECT b");
  });
});
