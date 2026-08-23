#!/usr/bin/env node
/**
 * pgsage evaluation CLI entrypoint.
 *
 * Usage:
 *   pnpm --filter @pgsage/eval run eval
 *
 * Requires:
 *   DATABASE_URL          — read-write connection string
 *   DATABASE_READONLY_URL — read-only connection string (falls back to DATABASE_URL)
 *   VOYAGE_API_KEY        — Voyage AI embeddings
 *   ANTHROPIC_API_KEY     — Claude via Mastra
 *
 * Outputs:
 *   packages/eval/results/scoreboard.json
 *   packages/eval/results/report.md
 */

import { db, embeddings } from "@pgsage/core";
import { fileURLToPath } from "node:url";
import { writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { runEval } from "./runner.js";
import { toJSON, toMarkdown, toConsoleSummary } from "./report.js";
import { EVAL_QUESTIONS } from "./questions.js";
import type { EvalResult } from "./types.js";

// ---------------------------------------------------------------------------
// Env validation
// ---------------------------------------------------------------------------

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    console.error(`${name} environment variable is required.`);
    process.exit(1);
  }
  return val;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const databaseUrl = requireEnv("DATABASE_URL");
  const readonlyUrl = process.env["DATABASE_READONLY_URL"] ?? databaseUrl;
  const voyageApiKey = requireEnv("VOYAGE_API_KEY");
  requireEnv("ANTHROPIC_API_KEY"); // validated here; Mastra reads it from env

  const pool = db.createPool(databaseUrl);
  const readonlyPool = db.createReadonlyPool(readonlyUrl);
  const embedder = new embeddings.VoyageEmbeddingProvider({
    apiKey: voyageApiKey,
  });

  console.log("pgsage Evaluation Harness");
  console.log(`Questions : ${EVAL_QUESTIONS.length}`);
  console.log(`Model     : anthropic/claude-sonnet-4-6`);
  console.log("");

  try {
    const scoreboard = await runEval(EVAL_QUESTIONS, {
      pool,
      readonlyPool,
      embedder,
      onProgress: (result: EvalResult, index: number, total: number) => {
        const icon =
          result.status === "pass"
            ? "PASS"
            : result.status === "fail"
              ? "FAIL"
              : "ERR ";
        const dur = `${(result.durationMs / 1000).toFixed(1)}s`;
        const retries =
          result.retries > 0 ? ` (${result.retries} retr${result.retries === 1 ? "y" : "ies"})` : "";
        console.log(
          `[${String(index).padStart(2, "0")}/${total}] ${icon} ${result.id.padEnd(14)} ${dur.padStart(6)}${retries}`,
        );
        if (result.status !== "pass") {
          console.log(`         ${result.validationDetails}`);
        }
      },
    });

    // Write outputs
    const resultsDir = join(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "results",
    );
    await mkdir(resultsDir, { recursive: true });

    const jsonPath = join(resultsDir, "scoreboard.json");
    const mdPath = join(resultsDir, "report.md");

    await writeFile(jsonPath, toJSON(scoreboard), "utf8");
    await writeFile(mdPath, toMarkdown(scoreboard), "utf8");

    console.log(toConsoleSummary(scoreboard));
    console.log(`Results written to:`);
    console.log(`  ${jsonPath}`);
    console.log(`  ${mdPath}`);
  } finally {
    await pool.end();
    await readonlyPool.end();
  }
}

void main();
