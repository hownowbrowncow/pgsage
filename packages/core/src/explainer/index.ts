/**
 * Explainer
 *
 * Post-execution stage that generates a concise natural-language answer
 * from the SQL query results. Uses a lightweight LLM call (same Mastra
 * Agent pattern as the planner) to summarize the data into 1–3 sentences.
 *
 * Usage:
 *   const explainer = createExplainer();
 *   const answer = await explainer.explain({ question, sql, ... });
 *   // answer — "Providence County has a median household income of $78,787 (±$1,722)."
 */

import { Agent } from "@mastra/core/agent";
import { z } from "zod";
import {
  EXPLAINER_SYSTEM_PROMPT,
  buildExplainerMessage,
  type ExplainerInput,
} from "./prompt.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ExplainerConfig {
  /**
   * Mastra model router string for the explainer LLM call.
   * @default "anthropic/claude-sonnet-4-6"
   */
  model?: string;
}

export interface Explainer {
  /**
   * Generate a natural-language answer from the query results.
   *
   * @param input  The question, SQL, result rows, and metadata.
   * @returns A concise 1–3 sentence answer string.
   */
  explain(input: ExplainerInput): Promise<string>;
}

// ---------------------------------------------------------------------------
// Zod schema for structured output
// ---------------------------------------------------------------------------

const explainerResultSchema = z.object({
  answer: z
    .string()
    .describe("A concise 1–3 sentence natural-language answer to the user's question"),
});

// ---------------------------------------------------------------------------
// Fallback answer (used when rows are empty or the LLM call fails)
// ---------------------------------------------------------------------------

function buildFallbackAnswer(input: ExplainerInput): string {
  if (input.rowCount === 0) {
    return `No matching data was found for "${input.question}".`;
  }
  return `Found ${String(input.rowCount)} result${input.rowCount === 1 ? "" : "s"}.`;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Creates a reusable Explainer that wraps a Mastra Agent.
 * The Agent is instantiated once and reused across all explain() calls.
 *
 * Requires the ANTHROPIC_API_KEY environment variable to be set.
 */
export function createExplainer(config: ExplainerConfig = {}): Explainer {
  const modelId = config.model ?? "anthropic/claude-sonnet-4-6";

  const agent = new Agent({
    id: "pgsage-explainer",
    name: "pgsage-explainer",
    instructions: EXPLAINER_SYSTEM_PROMPT,
    model: modelId,
  });

  return {
    async explain(input: ExplainerInput): Promise<string> {
      // Short-circuit: no rows → use fallback without an LLM call
      if (input.rowCount === 0) {
        return buildFallbackAnswer(input);
      }

      try {
        const userMessage = buildExplainerMessage(input);

        const result = await agent.generate(userMessage, {
          structuredOutput: { schema: explainerResultSchema },
        });

        const answer = result.object.answer;

        // Guard against empty or whitespace-only answers
        if (!answer || answer.trim().length === 0) {
          return buildFallbackAnswer(input);
        }

        return answer;
      } catch {
        // LLM failure should not break the pipeline — degrade gracefully
        return buildFallbackAnswer(input);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Convenience re-exports
// ---------------------------------------------------------------------------

export {
  EXPLAINER_SYSTEM_PROMPT,
  buildExplainerMessage,
} from "./prompt.js";
export type { ExplainerInput } from "./prompt.js";
