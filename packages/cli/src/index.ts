#!/usr/bin/env node
import { orchestrator } from "@pgsage/core";

/**
 * Thin CLI wrapper over the @pgsage/core SDK.
 *
 * Usage (once implemented): npx pgsage query "What's the median household
 * income in counties with population over 100,000?"
 *
 * Not yet implemented — Phase 7.
 */

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (command !== "query" || rest.length === 0) {
    console.error('Usage: pgsage query "<question>"');
    process.exitCode = 1;
    return;
  }

  const question = rest.join(" ");

  try {
    const result = await orchestrator.query(question);
    console.log(result.answer);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

void main();
