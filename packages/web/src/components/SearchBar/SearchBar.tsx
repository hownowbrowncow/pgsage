"use client";

import {
  useRef,
  useState,
  type KeyboardEvent,
  type ChangeEvent,
} from "react";
import { useTypingPlaceholder } from "@/hooks/useTypingPlaceholder";
import styles from "./SearchBar.module.css";

export interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onExampleClick: (question: string) => void;
  loading: boolean;
  /** When true, the spacer collapses and the bar docks to the top. */
  docked: boolean;
  /**
   * The data topic shown in the label.
   * e.g. "Census ACS data" — will be dynamic per dataset in the future.
   */
  topic: string;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  onExampleClick,
  loading,
  docked,
  topic,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  // Ghost text animation — paused when focused or user has typed something
  const { displayText, questions } = useTypingPlaceholder({
    paused: focused || value.length > 0,
    disabled: docked,
  });

  const showGhost = !focused && value.length === 0 && !docked;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !loading) {
      onSubmit();
    }
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
  };

  const handleExampleClick = (q: string) => {
    onExampleClick(q);
    // Blur input focus so the chip click feels clean
    inputRef.current?.blur();
  };

  return (
    <div className={styles.wrapper}>
      <div
        className={styles.spacer}
        style={{ height: docked ? "0px" : "calc(50vh - 140px)" }}
      />
      <div className={styles.sticky}>
        {/* Animated label */}
        <div className={docked ? styles.labelDocked : styles.labelExpanded}>
          Ask something about {topic}
        </div>

        {/* Input card */}
        <div className={styles.card}>
          {/* Ghost typing text */}
          {showGhost && (
            <div className={styles.ghost} aria-hidden="true">
              <span className={styles.ghostText}>{displayText}</span>
              <span className={styles.cursor} />
            </div>
          )}

          <input
            ref={inputRef}
            className={styles.input}
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder=""
            aria-label={`Ask something about ${topic}`}
          />
          <button
            className={styles.button}
            onClick={onSubmit}
            disabled={loading || value.trim().length === 0}
            type="button"
          >
            Run
          </button>
        </div>

        {/* Example question chips — only in empty state */}
        <div className={docked ? styles.chipsHidden : styles.chips}>
          {questions.map((q) => (
            <button
              key={q}
              className={styles.chip}
              onClick={() => handleExampleClick(q)}
              type="button"
              tabIndex={docked ? -1 : 0}
              title={q}
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
