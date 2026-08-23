/**
 * POST /api/query
 *
 * Accepts a natural-language question and streams the response as
 * Server-Sent Events:
 *   event: status  — { step: 0|1|2, label: string }
 *   event: result  — QueryResponse JSON
 *   event: error   — { message: string }
 *
 * Stream closes after result or error.
 */

import { NextResponse } from "next/server";
import { getAgent } from "@/lib/agent";
import { sseEvent, SSE_HEADERS } from "@/lib/sse";

interface QueryRequestBody {
  question?: unknown;
  model?: unknown;
  topK?: unknown;
  rowLimit?: unknown;
}

const STEP_LABELS = [
  "Planning query\u2026",
  "Querying Census data\u2026",
  "Checking results\u2026",
] as const;

export async function POST(request: Request): Promise<Response> {
  // -------------------------------------------------------------------------
  // 1. Parse and validate request body
  // -------------------------------------------------------------------------
  let body: QueryRequestBody;
  try {
    body = (await request.json()) as QueryRequestBody;
  } catch {
    return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
  }

  const question =
    typeof body.question === "string" ? body.question.trim() : "";
  if (!question) {
    return NextResponse.json(
      { message: 'Missing required field: "question"' },
      { status: 400 },
    );
  }

  // Optional overrides — type-narrow but don't fail on wrong types
  const model = typeof body.model === "string" ? body.model : undefined;
  const topK = typeof body.topK === "number" ? body.topK : undefined;
  const rowLimit = typeof body.rowLimit === "number" ? body.rowLimit : undefined;

  // -------------------------------------------------------------------------
  // 2. Initialise agent (singleton — throws on missing env vars)
  // -------------------------------------------------------------------------
  let agent: ReturnType<typeof getAgent>;
  try {
    agent = getAgent();
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to initialise agent";
    return NextResponse.json({ message }, { status: 500 });
  }

  // -------------------------------------------------------------------------
  // 3. Stream SSE response
  // -------------------------------------------------------------------------
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const enqueue = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(sseEvent(event, data)));
      };

      try {
        // Step 0: Planning
        enqueue("status", { step: 0, label: STEP_LABELS[0] });

        // Step 1: Querying (emitted right before the SDK call)
        enqueue("status", { step: 1, label: STEP_LABELS[1] });

        // Execute the query (this takes 3-8s typically)
        const result = await agent.query(question);

        // Step 2: Checking (emitted after SDK resolves, before flushing result)
        enqueue("status", { step: 2, label: STEP_LABELS[2] });

        // Send the result
        enqueue("result", result);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "An unexpected error occurred";
        enqueue("error", { message });
      } finally {
        controller.close();
      }
    },
  });

  // The model/topK/rowLimit overrides are not yet wired through (the singleton
  // agent uses defaults). This is intentional for Phase 4 — per-request config
  // overrides will be added when the orchestrator supports them.
  void model;
  void topK;
  void rowLimit;

  return new Response(stream, { headers: SSE_HEADERS });
}
