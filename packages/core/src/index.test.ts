import { describe, expect, it } from "vitest";
import * as pgsage from "./index.js";

describe("@pgsage/core", () => {
  it("exposes all pipeline stage modules", () => {
    expect(pgsage.introspector).toBeDefined();
    expect(pgsage.retriever).toBeDefined();
    expect(pgsage.planner).toBeDefined();
    expect(pgsage.validator).toBeDefined();
    expect(pgsage.estimator).toBeDefined();
    expect(pgsage.executor).toBeDefined();
    expect(pgsage.corrector).toBeDefined();
    expect(pgsage.orchestrator).toBeDefined();
  });

  it("planner exposes createPlanner factory", () => {
    expect(typeof pgsage.planner.createPlanner).toBe("function");
  });

  it("exposes createAgent directly at the top level", () => {
    expect(typeof pgsage.createAgent).toBe("function");
  });

  it("exposes createPool and createReadonlyPool directly at the top level", () => {
    expect(typeof pgsage.createPool).toBe("function");
    expect(typeof pgsage.createReadonlyPool).toBe("function");
  });

  it("exposes VoyageEmbeddingProvider directly at the top level", () => {
    expect(typeof pgsage.VoyageEmbeddingProvider).toBe("function");
  });
});
