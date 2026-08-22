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

  it("remaining stage stubs throw a clear not-implemented error until built out", async () => {
    await expect(pgsage.orchestrator.query("test question")).rejects.toThrow("Not implemented");
  });
});
