/**
 * POST /api/query
 *
 * Accepts a natural-language question and streams the response as
 * Server-Sent Events:
 *   event: status  — { step: number, label: string }
 *   event: result  — QueryResponse JSON
 *   event: error   — { message: string }
 *
 * Progress steps (emitted by the SDK orchestrator via onProgress):
 *   0 — Searching schema…
 *   1 — Generating SQL…
 *   2 — Validating & executing…
 *   3 — Correcting query…  (only on retry)
 *   4 — Summarizing results…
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

/** Server-side timeout — 90s to give the SDK plenty of room. */
const SERVER_TIMEOUT_MS = 90_000;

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

      // Server-side timeout: if the SDK takes too long, abort and close
      const timeoutId = setTimeout(() => {
        enqueue("error", { message: "Request timed out — try a simpler question." });
        controller.close();
      }, SERVER_TIMEOUT_MS);

      try {
        const result = await agent.query(question, {
          onProgress: (step, label) => {
            enqueue("status", { step, label });
          },
        });

        clearTimeout(timeoutId);
        enqueue("result", result);
      } catch (err) {
        clearTimeout(timeoutId);
        const message =
          err instanceof Error ? err.message : "An unexpected error occurred";
        enqueue("error", { message });
      } finally {
        controller.close();
      }
    },
  });

  // The model/topK/rowLimit overrides are not yet wired through (the singleton
  // agent uses defaults). This is intentional — per-request config overrides
  // will be added when the orchestrator supports them.
  void model;
  void topK;
  void rowLimit;

  return new Response(stream, { headers: SSE_HEADERS });
}
