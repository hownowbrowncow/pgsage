import { describe, it, expect, vi } from "vitest";
import { createAgent } from "./index.js";
import type { OrchestratorConfig } from "./index.js";
import type pg from "pg";

// ---------------------------------------------------------------------------
// Mock factories
// ---------------------------------------------------------------------------

/** Transaction-control and SET statements issued by the executor itself. */
function isControl(sql: string): boolean {
  return /^(BEGIN|COMMIT|ROLLBACK|SET LOCAL)/.test(sql);
}

/** Minimal pg Pool mock that records queries and returns preset results. */
function makePool(
  explainCost = 100,
  explainRows = 50,
  execRows: Record<string, unknown>[] = [{ id: 1, value: "test" }],
): InstanceType<typeof pg.Pool> {
  const release = vi.fn();
  const client = {
    query: vi.fn((sql: string) => {
      if (isControl(sql)) return Promise.resolve({ rows: [], fields: [] });
      // Execute query
      return Promise.resolve({
        rows: execRows,
        fields: execRows.length > 0
          ? Object.keys(execRows[0]!).map((name) => ({ name }))
          : [],
      });
    }),
    release,
  };

  return {
    query: vi.fn((sql: string) => {
      // EXPLAIN calls come through the pool directly (not via connect())
      if (sql.startsWith("EXPLAIN")) {
        return Promise.resolve({
          rows: [{
            "QUERY PLAN": [{
              Plan: { "Total Cost": explainCost, "Plan Rows": explainRows },
            }],
          }],
        });
      }
      return Promise.resolve({ rows: [], fields: [] });
    }),
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as InstanceType<typeof pg.Pool>;
}

/** Minimal embedder mock that returns a fixed 1024-dim vector. */
function makeEmbedder() {
  return {
    dimensions: 1024,
    modelId: "mock-embedder",
    embed: vi.fn().mockResolvedValue({ embeddings: [new Array(1024).fill(0.1) as number[]] }),
  };
}

/** Minimal retriever mock — patches the module to bypass pgvector. */
async function withMockedRetrieve<T>(
  mockChunks: unknown[],
  fn: () => Promise<T>,
): Promise<T> {
  const retrieverMod = await import("../retriever/index.js");
  const spy = vi.spyOn(retrieverMod, "retrieve").mockResolvedValue(mockChunks as never);
  try {
    return await fn();
  } finally {
    spy.mockRestore();
  }
}

/** Minimal planner mock — patches createPlanner to return a fixed plan. */
async function withMockedPlanner<T>(
  sql: string,
  assumptions: string[],
  fn: () => Promise<T>,
): Promise<T> {
  const plannerMod = await import("../planner/index.js");
  const spy = vi.spyOn(plannerMod, "createPlanner").mockReturnValue({
    plan: vi.fn().mockResolvedValue({ sql, assumptions, displayHint: "table" as const }),
  });
  try {
    return await fn();
  } finally {
    spy.mockRestore();
  }
}

/** Minimal explainer mock — patches createExplainer to return a fixed answer. */
async function withMockedExplainer<T>(
  answer: string,
  fn: () => Promise<T>,
): Promise<T> {
  const explainerMod = await import("../explainer/index.js");
  const spy = vi.spyOn(explainerMod, "createExplainer").mockReturnValue({
    explain: vi.fn().mockResolvedValue(answer),
  });
  try {
    return await fn();
  } finally {
    spy.mockRestore();
  }
}

function makeConfig(overrides: Partial<OrchestratorConfig> = {}): OrchestratorConfig {
  return {
    pool: makePool(),
    readonlyPool: makePool(),
    embedder: makeEmbedder(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("createAgent()", () => {
  it("returns a QueryResponse with expected shape", async () => {
    const config = makeConfig();

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT id, value FROM public.foo LIMIT 10", [], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          const result = await agent.query("test question");

          expect(result).toMatchObject({
            sql: expect.stringContaining("SELECT") as unknown,
            assumptions: expect.any(Array) as unknown,
            displayHint: expect.stringMatching(/^(big|statrow|bar|grouped|table)$/) as unknown,
            rows: expect.any(Array) as unknown,
            rowCount: expect.any(Number) as unknown,
            fields: expect.any(Array) as unknown,
            truncated: expect.any(Boolean) as unknown,
            attempts: expect.any(Array) as unknown,
            answer: expect.any(String) as unknown,
          });
        });
      });
    });
  });

  it("rejects when the generated SQL fails validation", async () => {
    const config = makeConfig();

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("DROP TABLE public.foo", [], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          await expect(agent.query("test question")).rejects.toThrow(/validation failed/i);
        });
      });
    });
  });

  it("rejects when the cost estimate exceeds the threshold", async () => {
    // Set a very low cost threshold so any query triggers it
    const config = makeConfig({
      pool: makePool(999_999_999, 50), // huge cost
      costThreshold: 1,
    });

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT * FROM public.foo", [], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          await expect(agent.query("test question")).rejects.toThrow(/cost check failed/i);
        });
      });
    });
  });

  it("includes assumptions in the response", async () => {
    const config = makeConfig();

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT 1 LIMIT 1", ["Assuming county-level only"], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          const result = await agent.query("test question");
          expect(result.assumptions).toContain("Assuming county-level only");
        });
      });
    });
  });

  it("answer is the string returned by the explainer", async () => {
    const config = makeConfig();
    const expectedAnswer = "The median income in Providence County is $78,787.";

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT 1 LIMIT 1", [], async () => {
        await withMockedExplainer(expectedAnswer, async () => {
          const agent = createAgent(config);
          const result = await agent.query("What is the median income?");
          expect(result.answer).toBe(expectedAnswer);
        });
      });
    });
  });

  it("answer reflects explainer output for zero-row results", async () => {
    const config = makeConfig({
      readonlyPool: makePool(100, 50, []), // empty rows
    });

    await withMockedRetrieve([], async () => {
      await withMockedPlanner(
        "SELECT * FROM public.foo WHERE id = 'nonexistent' LIMIT 10",
        [],
        async () => {
          await withMockedExplainer("No matching data was found.", async () => {
            const agent = createAgent(config);
            const result = await agent.query("Find something nonexistent");
            expect(result.answer).toBe("No matching data was found.");
          });
        },
      );
    });
  });

  it("throws when correction is exhausted", async () => {
    // Pool that always fails execute queries
    const release = vi.fn();
    const failClient = {
      query: vi.fn((sql: string) => {
        if (isControl(sql)) return Promise.resolve({ rows: [], fields: [] });
        return Promise.reject(new Error("always fails"));
      }),
      release,
    };
    const failPool = makePool(); // for EXPLAIN
    vi.spyOn(failPool, "connect").mockResolvedValue(failClient as never);

    const config = makeConfig({
      readonlyPool: failPool,
      maxRetries: 1,
    });

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT * FROM public.foo", [], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          await expect(agent.query("test question")).rejects.toThrow(/could not produce/i);
        });
      });
    });
  });

  it("calls onProgress with steps 0, 1, 2, 4 on a successful first-attempt query", async () => {
    const config = makeConfig();
    const steps: { step: number; label: string }[] = [];

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT id, value FROM public.foo LIMIT 10", [], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          await agent.query("test question", {
            onProgress: (step, label) => { steps.push({ step, label }); },
          });
        });
      });
    });

    // Steps 0, 1, 2 always emitted; step 3 only on retry; step 4 at explainer
    expect(steps.map((s) => s.step)).toEqual([0, 1, 2, 4]);
    expect(steps[0]?.label).toMatch(/schema/i);
    expect(steps[1]?.label).toMatch(/sql/i);
    expect(steps[2]?.label).toMatch(/validat/i);
    expect(steps[3]?.label).toMatch(/summar/i);
  });

  it("emits step 3 (correcting) when a retry occurs", async () => {
    // Pool: first execute call fails, second succeeds
    const release = vi.fn();
    let callCount = 0;
    const retryClient = {
      query: vi.fn((sql: string) => {
        if (isControl(sql)) return Promise.resolve({ rows: [], fields: [] });
        callCount++;
        if (callCount === 1) return Promise.reject(new Error("syntax error")); // first attempt fails
        return Promise.resolve({
          rows: [{ id: 1 }],
          fields: [{ name: "id" }],
        });
      }),
      release,
    };
    const retryPool = makePool();
    vi.spyOn(retryPool, "connect").mockResolvedValue(retryClient as never);

    const config = makeConfig({ readonlyPool: retryPool });
    const steps: number[] = [];

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT * FROM public.foo", [], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          await agent.query("test question", {
            onProgress: (step) => { steps.push(step); },
          });
        });
      });
    });

    expect(steps).toContain(3); // "Correcting query…" was emitted
  });

  it("executes the winning query exactly once and returns its rows", async () => {
    const dataQueries: string[] = [];
    let call = 0;
    const client = {
      query: vi.fn((sql: string) => {
        if (isControl(sql)) return Promise.resolve({ rows: [], fields: [] });
        dataQueries.push(sql);
        call++;
        return Promise.resolve({ rows: [{ run: call }], fields: [{ name: "run" }] });
      }),
      release: vi.fn(),
    };
    const readonlyPool = makePool();
    vi.spyOn(readonlyPool, "connect").mockResolvedValue(client as never);
    const config = makeConfig({ readonlyPool });

    await withMockedRetrieve([], async () => {
      await withMockedPlanner("SELECT 1 AS run LIMIT 1", [], async () => {
        await withMockedExplainer("Test answer.", async () => {
          const agent = createAgent(config);
          const result = await agent.query("test question");
          expect(dataQueries).toHaveLength(1);
          expect(result.rows).toEqual([{ run: 1 }]);
        });
      });
    });
  });
});
