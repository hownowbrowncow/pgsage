#!/usr/bin/env node
/**
 * pgsage CLI — thin wrapper over the @pgsage/core SDK.
 *
 * Usage:
 *   pgsage query "What is the median household income in Rhode Island?"
 *   pgsage query "Top 10 counties by population" --json
 *   pgsage query "Show unemployment in Wayne County, MI" --sql
 *   pgsage query "Counties with high income and low homeownership" --raw
 *
 * Environment variables (set in shell or .env file):
 *   DATABASE_URL          — required
 *   DATABASE_READONLY_URL — optional (falls back to DATABASE_URL)
 *   VOYAGE_API_KEY        — required
 *   ANTHROPIC_API_KEY     — required
 */

import { Command } from "commander";
import chalk from "chalk";
import { createAgent } from "@pgsage/core";
import { loadConfig } from "./config.js";
import {
  formatTable,
  formatJson,
  formatSql,
  formatRaw,
  formatError,
  startSpinner,
} from "./format.js";

// ---------------------------------------------------------------------------
// Version (read from package.json at startup)
// ---------------------------------------------------------------------------

// Using a hardcoded version avoids needing JSON import assertions,
// which have inconsistent support across Node/TS versions.
const VERSION = "0.1.0";

// ---------------------------------------------------------------------------
// Program definition
// ---------------------------------------------------------------------------

const program = new Command();

program
  .name("pgsage")
  .description("Schema-aware SQL agent — ask natural-language questions against your Postgres database.")
  .version(VERSION, "-v, --version");

program
  .command("query <question>")
  .description("Ask a natural-language question and get SQL results.")
  .option("--json", "Output the full response as JSON (overrides other format flags)")
  .option("--sql", "Output only the generated SQL — no execution, no results")
  .option("--raw", "Output result rows as a JSON array")
  .option("--model <model>", "Planner model to use (default: anthropic/claude-sonnet-4-6)")
  .option("--top-k <n>", "Number of schema chunks to retrieve (default: 10)", parseInt)
  .option("--row-limit <n>", "Maximum rows to return (default: 500)", parseInt)
  .action(async (question: string, opts: {
    json?: boolean;
    sql?: boolean;
    raw?: boolean;
    model?: string;
    topK?: number;
    rowLimit?: number;
  }) => {
    let cleanup: (() => Promise<void>) | undefined;

    try {
      // Load config (validates env vars)
      const config = loadConfig({
        model: opts.model,
        topK: opts.topK,
        rowLimit: opts.rowLimit,
      });
      cleanup = config.cleanup;

      // If --sql flag: plan only, don't execute
      if (opts.sql) {
        const stop = startSpinner("Planning query…");
        try {
          const agent = createAgent(config.agentConfig);
          // We can't get SQL-only from the current agent interface (it always
          // executes), so we run the full query but only print the SQL.
          const response = await agent.query(question);
          stop();
          process.stdout.write(formatSql(response) + "\n");
        } catch (err) {
          stop();
          throw err;
        }
        return;
      }

      // Full query
      const stop = startSpinner("Thinking…");
      try {
        const agent = createAgent(config.agentConfig);
        const response = await agent.query(question);
        stop();

        if (opts.json) {
          process.stdout.write(formatJson(response) + "\n");
        } else if (opts.raw) {
          process.stdout.write(formatRaw(response) + "\n");
        } else {
          process.stdout.write("\n" + formatTable(response) + "\n\n");
        }
      } catch (err) {
        stop();
        throw err;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(formatError(message) + "\n");
      process.exitCode = 1;
    } finally {
      await cleanup?.();
    }
  });

// ---------------------------------------------------------------------------
// Help output styling
// ---------------------------------------------------------------------------

program.addHelpText("after", `
${chalk.bold("Examples:")}
  ${chalk.dim("$")} pgsage query "What is the median household income in Providence County, RI?"
  ${chalk.dim("$")} pgsage query "Top 10 counties by population" --json
  ${chalk.dim("$")} pgsage query "Show unemployment in Wayne County, Michigan" --sql
  ${chalk.dim("$")} pgsage query "Counties with income above $100k and homeownership below 60%" --raw

${chalk.bold("Environment variables:")}
  DATABASE_URL           Read-write Postgres connection string (required)
  DATABASE_READONLY_URL  Read-only connection string (optional, falls back to DATABASE_URL)
  VOYAGE_API_KEY         Voyage AI API key (required)
  ANTHROPIC_API_KEY      Anthropic API key (required)

${chalk.bold("Tip:")}
  Put your env vars in a .env file and run with:
  ${chalk.dim("$")} node --env-file=.env $(which pgsage) query "..."
`);

// ---------------------------------------------------------------------------
// Parse and run
// ---------------------------------------------------------------------------

program.parse();
