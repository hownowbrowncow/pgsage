/**
 * useTypingPlaceholder — animates a typing/deleting sequence through a list
 * of example questions, simulating a person typing and erasing.
 *
 * Phases per question:
 *   waiting  → 500ms pause (empty string before starting to type)
 *   typing   → append one character every TYPE_MS ms
 *   pausing  → hold the full question for PAUSE_MS ms
 *   deleting → remove one character every DELETE_MS ms
 *
 * When `paused` is true (user focused or typed), the animation freezes.
 * When `disabled` is true (docked — results exist), the animation stops
 * and returns an empty string.
 *
 * Respects prefers-reduced-motion: cycles through full questions statically
 * with no character-by-character animation.
 */

"use client";

import { useEffect, useRef, useState } from "react";

export const EXAMPLE_QUESTIONS = [
  "Which county in RI has the highest median household income?",
  "Top 10 counties by poverty rate",
  "Compare homeownership rates across New England states",
] as const;

type Phase = "waiting" | "typing" | "pausing" | "deleting";

const TYPE_MS = 55;
const DELETE_MS = 28;
const PAUSE_MS = 2200;
const WAIT_MS = 500;
// How long to show each question in reduced-motion mode
const REDUCED_MOTION_INTERVAL_MS = 4000;

export interface UseTypingPlaceholderOptions {
  /** Freeze the animation (user has focused/typed). */
  paused: boolean;
  /** Disable entirely (docked state — results exist). */
  disabled: boolean;
}

export interface UseTypingPlaceholderResult {
  /** The current display text (partial or full question). */
  displayText: string;
  /** The full list of example questions (for rendering chips). */
  questions: readonly string[];
}

export function useTypingPlaceholder({
  paused,
  disabled,
}: UseTypingPlaceholderOptions): UseTypingPlaceholderResult {
  const [displayText, setDisplayText] = useState("");
  const phaseRef = useRef<Phase>("waiting");
  const questionIndexRef = useRef(0);
  const charIndexRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Detect reduced-motion preference once on mount
  const prefersReducedMotion =
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

  useEffect(() => {
    if (disabled) {
      setDisplayText("");
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    // Reduced-motion: cycle through full questions on a timer
    if (prefersReducedMotion) {
      const questions = EXAMPLE_QUESTIONS;
      let idx = 0;
      setDisplayText(questions[idx] ?? "");

      const interval = setInterval(() => {
        idx = (idx + 1) % questions.length;
        setDisplayText(questions[idx] ?? "");
      }, REDUCED_MOTION_INTERVAL_MS);

      return () => clearInterval(interval);
    }

    // Full animation loop
    const tick = () => {
      if (paused) {
        // Re-schedule without advancing state
        timerRef.current = setTimeout(tick, 100);
        return;
      }

      const question = EXAMPLE_QUESTIONS[questionIndexRef.current] ?? "";
      const phase = phaseRef.current;

      if (phase === "waiting") {
        setDisplayText("");
        charIndexRef.current = 0;
        phaseRef.current = "typing";
        timerRef.current = setTimeout(tick, WAIT_MS);
      } else if (phase === "typing") {
        const nextChar = charIndexRef.current + 1;
        setDisplayText(question.slice(0, nextChar));
        charIndexRef.current = nextChar;
        if (nextChar >= question.length) {
          phaseRef.current = "pausing";
          timerRef.current = setTimeout(tick, PAUSE_MS);
        } else {
          timerRef.current = setTimeout(tick, TYPE_MS);
        }
      } else if (phase === "pausing") {
        phaseRef.current = "deleting";
        timerRef.current = setTimeout(tick, DELETE_MS);
      } else if (phase === "deleting") {
        const nextChar = charIndexRef.current - 1;
        setDisplayText(question.slice(0, nextChar));
        charIndexRef.current = nextChar;
        if (nextChar <= 0) {
          // Move to next question
          questionIndexRef.current =
            (questionIndexRef.current + 1) % EXAMPLE_QUESTIONS.length;
          phaseRef.current = "waiting";
          timerRef.current = setTimeout(tick, WAIT_MS);
        } else {
          timerRef.current = setTimeout(tick, DELETE_MS);
        }
      }
    };

    timerRef.current = setTimeout(tick, WAIT_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [disabled, paused, prefersReducedMotion]);

  return { displayText, questions: EXAMPLE_QUESTIONS };
}
