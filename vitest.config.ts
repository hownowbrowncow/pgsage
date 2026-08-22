import { defineConfig } from "vitest/config";

// NOTE: This root config is a convenience for running `pnpm exec vitest run`
// across the whole monorepo from the repo root during local development.
// Turbo drives the actual `test` pipeline by invoking each package's own
// `vitest run` from within that package's directory (see turbo.json), which
// picks up Vitest's defaults (environment: node, include: **/*.test.ts)
// scoped to that package — no "projects"/workspace config needed there.
export default defineConfig({
  test: {
    environment: "node",
    exclude: ["**/node_modules/**", "**/dist/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      exclude: ["**/dist/**", "**/*.test.ts"],
    },
  },
});
