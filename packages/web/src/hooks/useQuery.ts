/**
 * useQuery — SSE client hook for the pgsage query API.
 *
 * Manages the full lifecycle: submit question → read SSE stream →
 * accumulate results. Aborts in-flight requests on re-submit or unmount.
 *
 * Features:
 * - Tracks elapsed time (updated every 100ms while loading)
 * - Client-side 65s timeout (slightly less than server's 90s)
 * - Stores stepLabel from SSE status events for granular UI feedback
 * - Stores lastQuestion for "try again" UX
 * - Better error messages for network failures vs timeouts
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

/** Client-side timeout — abort after 65s (server times out at 90s). */
const CLIENT_TIMEOUT_MS = 65_000;

/** Elapsed timer tick interval in ms. */
const ELAPSED_TICK_MS = 100;

const INITIAL_STATE: QueryState = {
  loading: false,
  step: 0,
  stepLabel: "",
  elapsedMs: 0,
  results: [],
  error: null,
  lastQuestion: "",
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

/** Format a network error into a user-friendly message. */
function friendlyError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "AbortError") return "Request cancelled.";
    if (err.message.includes("Failed to fetch") || err.name === "TypeError") {
      return "Connection lost — check your network and try again.";
    }
    return err.message;
  }
  return "An unexpected error occurred.";
}

export interface UseQueryReturn {
  state: QueryState;
  submit: (question: string) => void;
  toggle: (id: number, key: "sqlOpen" | "tableOpen") => void;
  clearError: () => void;
}

export function useQuery(): UseQueryReturn {
  const [state, setState] = useState<QueryState>(INITIAL_STATE);
  const abortRef = useRef<AbortController | null>(null);
  const elapsedIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTimeRef = useRef<number>(0);

  const stopTimers = useCallback(() => {
    if (elapsedIntervalRef.current) {
      clearInterval(elapsedIntervalRef.current);
      elapsedIntervalRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const submit = useCallback(
    (question: string) => {
      const trimmed = question.trim();
      if (!trimmed) return;

      // Abort any in-flight request and stop timers
      abortRef.current?.abort();
      stopTimers();

      const controller = new AbortController();
      abortRef.current = controller;
      startTimeRef.current = Date.now();

      setState((prev) => ({
        ...prev,
        loading: true,
        step: 0,
        stepLabel: "Starting\u2026",
        elapsedMs: 0,
        error: null,
        lastQuestion: trimmed,
      }));

      // Start elapsed time ticker
      elapsedIntervalRef.current = setInterval(() => {
        setState((prev) =>
          prev.loading
            ? { ...prev, elapsedMs: Date.now() - startTimeRef.current }
            : prev,
        );
      }, ELAPSED_TICK_MS);

      // Client-side timeout
      timeoutRef.current = setTimeout(() => {
        controller.abort();
        stopTimers();
        setState((prev) => ({
          ...prev,
          loading: false,
          error: "Request timed out — try a simpler question.",
        }));
      }, CLIENT_TIMEOUT_MS);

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
                setState((prev) => ({
                  ...prev,
                  step: payload.step,
                  stepLabel: payload.label,
                }));
              } else if (evt.event === "result") {
                const payload = JSON.parse(evt.data) as QueryResponse;
                const result: QueryResult = {
                  ...payload,
                  id: Date.now(),
                  question: trimmed,
                  sqlOpen: false,
                  tableOpen: false,
                };
                stopTimers();
                setState((prev) => ({
                  ...prev,
                  loading: false,
                  elapsedMs: Date.now() - startTimeRef.current,
                  results: [result, ...prev.results],
                }));
              } else if (evt.event === "error") {
                const payload = JSON.parse(evt.data) as ErrorEvent;
                stopTimers();
                setState((prev) => ({
                  ...prev,
                  loading: false,
                  error: payload.message,
                }));
              }
            }
          }
        } catch (err) {
          if (controller.signal.aborted) return; // intentional abort (timeout handled separately)
          stopTimers();
          setState((prev) => ({
            ...prev,
            loading: false,
            error: friendlyError(err),
          }));
        }
      })();
    },
    [stopTimers],
  );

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

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  return { state, submit, toggle, clearError };
}
