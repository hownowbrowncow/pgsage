"use client";

import { useRef, type KeyboardEvent, type ChangeEvent } from "react";
import styles from "./SearchBar.module.css";

export interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  loading: boolean;
  /** When true, the spacer collapses and the bar docks to the top. */
  docked: boolean;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  loading,
  docked,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !loading) {
      onSubmit();
    }
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
  };

  return (
    <>
      <div
        className={styles.spacer}
        style={{ height: docked ? "0px" : "calc(50vh - 120px)" }}
      />
      <div className={styles.sticky}>
        <div className={styles.card}>
          <input
            ref={inputRef}
            className={styles.input}
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            placeholder="Which counties have the highest median household income?"
            aria-label="Ask a question about Census data"
          />
          <button
            className={styles.button}
            onClick={onSubmit}
            disabled={loading}
            type="button"
          >
            Run
          </button>
        </div>
      </div>
    </>
  );
}
