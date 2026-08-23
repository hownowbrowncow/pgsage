/**
 * Planner
 *
 * Calls Claude (via Mastra Agent) with the retrieved schema context and
 * few-shot examples to generate a SQL query plus stated assumptions about
 * ambiguous terms.
 *
 * Usage:
 *   const planner = createPlanner({ model: "anthropic/claude-sonnet-4-6" });
 *   const result = await planner.plan(question, retrievedChunks);
 *   // result.sql — the generated SELECT query
 *   // result.assumptions — list of interpretive assumptions
 */

import { Agent } from "@mastra/core/agent";
import { z } from "zod";
import type { RetrievedSchemaChunk } from "../retriever/index.js";
import {
  SYSTEM_PROMPT,
  DEFAULT_FEW_SHOT_EXAMPLES,
  buildUserMessage,
  type FewShotExample,
} from "./prompt.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Display hint values — matches the four visualization types in the web UI. */
export type DisplayHint = "big" | "statrow" | "bar" | "grouped" | "table";

export interface PlanResult {
  /** The generated PostgreSQL SELECT query. Empty string if no query could be produced. */
  sql: string;
  /** Plain-English assumptions made about ambiguous terms or requirements. */
  assumptions: string[];
  /**
   * Suggested UI visualization layout for the result.
   * - `"big"` — single scalar answer (one row, one numeric value)
   * - `"statrow"` — 2–4 related metrics about the same subject
   * - `"bar"` — ranked list of one metric across many geographies
   * - `"grouped"` — two-series comparison across geographies
   * - `"table"` — default fallback for general tabular data
   */
  displayHint: DisplayHint;
}

export interface PlannerConfig {
  /**
   * Mastra model router string.
   * @default "anthropic/claude-sonnet-4-6"
   */
  model?: string;
  /**
   * Override the default few-shot examples sent with every plan call.
   * Pass an empty array to disable examples.
   */
  examples?: FewShotExample[];
}

/** One prior attempt that failed, used by the corrector to re-plan. */
export interface PriorAttempt {
  /** The SQL that was generated and failed (or returned suspicious results). */
  sql: string;
  /** The error message or zero-row explanation from the executor/corrector. */
  error: string;
}

export interface PlanOptions {
  /**
   * Per-call few-shot example override. Falls back to the config-level
   * examples, then the built-in Census examples.
   */
  examples?: FewShotExample[];
  /**
   * Prior failed attempts to include in the prompt so the model can learn
   * from its mistakes. Populated by the corrector on retry calls.
   */
  errorContext?: PriorAttempt[];
}

export interface Planner {
  /**
   * Generate a SQL query and assumptions for a natural-language question.
   *
   * @param question  The user's natural-language question.
   * @param context   Schema chunks retrieved from pgvector similarity search.
   * @param options   Optional per-call overrides.
   */
  plan(
    question: string,
    context: RetrievedSchemaChunk[],
    options?: PlanOptions,
  ): Promise<PlanResult>;
}

// ---------------------------------------------------------------------------
// Zod schema for structured output
// ---------------------------------------------------------------------------

const planResultSchema = z.object({
  sql: z.string().describe("A valid PostgreSQL SELECT query, or empty string if none can be produced"),
  assumptions: z
    .array(z.string())
    .describe("Plain-English assumptions about ambiguous terms or interpretations"),
  displayHint: z
    .enum(["big", "statrow", "bar", "grouped", "table"])
    .describe(
      "Suggested UI visualization layout. " +
        "Use 'big' for a single scalar answer (one row, one primary numeric value, e.g. a county's median income). " +
        "Use 'statrow' for 2-4 related metrics about the same subject (e.g. a housing snapshot with home value, rent, and homeownership rate). " +
        "Use 'bar' for a ranked list of one metric across many geographies (e.g. top 10 counties by income). " +
        "Use 'grouped' for two-series comparisons across geographies (e.g. rent in 2020 vs 2024 by state). " +
        "Use 'table' as the default fallback for general tabular data that does not fit the above.",
    ),
});

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Creates a reusable Planner that wraps a Mastra Agent.
 * The Agent is instantiated once and reused across all plan() calls.
 *
 * Requires the ANTHROPIC_API_KEY environment variable to be set.
 */
export function createPlanner(config: PlannerConfig = {}): Planner {
  const modelId = config.model ?? "anthropic/claude-sonnet-4-6";
  const configExamples = config.examples ?? DEFAULT_FEW_SHOT_EXAMPLES;

  const agent = new Agent({
    id: "pgsage-planner",
    name: "pgsage-planner",
    instructions: SYSTEM_PROMPT,
    model: modelId,
  });

  return {
    async plan(
      question: string,
      context: RetrievedSchemaChunk[],
      options: PlanOptions = {},
    ): Promise<PlanResult> {
      const examples = options.examples ?? configExamples;
      const userMessage = buildUserMessage(question, context, examples, options.errorContext);

      const result = await agent.generate(userMessage, {
        structuredOutput: { schema: planResultSchema },
      });

      return result.object;
    },
  };
}

// ---------------------------------------------------------------------------
// Convenience re-exports
// ---------------------------------------------------------------------------

export { SYSTEM_PROMPT, DEFAULT_FEW_SHOT_EXAMPLES, formatSchemaContext, buildUserMessage } from "./prompt.js";
export type { FewShotExample } from "./prompt.js";
