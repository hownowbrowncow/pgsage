/**
 * useQuery — SSE client hook for the pgsage query API.
 *
 * Manages the full lifecycle: submit question → read SSE stream →
 * accumulate results. Aborts in-flight requests on re-submit or unmount.
 */

"use client";

import { useCallback, useRef, useState } from "react";
import type {
  QueryState,
  QueryResult,
  QueryResponse,
  StatusEvent,
  ErrorEvent,
} from "@/types/query";

const INITIAL_STATE: QueryState = {
  loading: false,
  step: 0,
  results: [],
  error: null,
};

/**
 * Parse a raw SSE text chunk into individual events.
 *
 * SSE format:
 *   event: <name>\n
 *   data: <json>\n
 *   \n
 */
function parseSSE(raw: string): { event: string; data: string }[] {
  const events: { event: string; data: string }[] = [];
  const blocks = raw.split("\n\n");

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    let event = "";
    let data = "";

    for (const line of trimmed.split("\n")) {
      if (line.startsWith("event: ")) {
        event = line.slice(7);
      } else if (line.startsWith("data: ")) {
        data = line.slice(6);
      }
    }

    if (event && data) {
      events.push({ event, data });
    }
  }

  return events;
}

export interface UseQueryReturn {
  state: QueryState;
  submit: (question: string) => void;
  toggle: (id: number, key: "sqlOpen" | "tableOpen") => void;
}

export function useQuery(): UseQueryReturn {
  const [state, setState] = useState<QueryState>(INITIAL_STATE);
  const abortRef = useRef<AbortController | null>(null);

  const submit = useCallback((question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;

    // Abort any in-flight request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState((prev) => ({
      ...prev,
      loading: true,
      step: 0,
      error: null,
    }));

    void (async () => {
      try {
        const response = await fetch("/api/query", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: trimmed }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const body = (await response.json()) as { message?: string };
          throw new Error(body.message ?? `HTTP ${String(response.status)}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("No response stream");

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Process complete SSE blocks (delimited by \n\n)
          const events = parseSSE(buffer);

          // Keep any incomplete trailing block in the buffer
          const lastDoubleNewline = buffer.lastIndexOf("\n\n");
          if (lastDoubleNewline >= 0) {
            buffer = buffer.slice(lastDoubleNewline + 2);
          }

          for (const evt of events) {
            if (evt.event === "status") {
              const payload = JSON.parse(evt.data) as StatusEvent;
              setState((prev) => ({ ...prev, step: payload.step }));
            } else if (evt.event === "result") {
              const payload = JSON.parse(evt.data) as QueryResponse;
              const result: QueryResult = {
                ...payload,
                id: Date.now(),
                question: trimmed,
                sqlOpen: false,
                tableOpen: false,
              };
              setState((prev) => ({
                ...prev,
                loading: false,
                results: [result, ...prev.results],
              }));
            } else if (evt.event === "error") {
              const payload = JSON.parse(evt.data) as ErrorEvent;
              setState((prev) => ({
                ...prev,
                loading: false,
                error: payload.message,
              }));
            }
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return; // intentional abort
        const message =
          err instanceof Error ? err.message : "An unexpected error occurred";
        setState((prev) => ({ ...prev, loading: false, error: message }));
      }
    })();
  }, []);

  const toggle = useCallback(
    (id: number, key: "sqlOpen" | "tableOpen") => {
      setState((prev) => ({
        ...prev,
        results: prev.results.map((r) =>
          r.id === id ? { ...r, [key]: !r[key] } : r,
        ),
      }));
    },
    [],
  );

  return { state, submit, toggle };
}
