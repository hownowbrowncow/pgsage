"use client";

import styles from "./LoadingIndicator.module.css";

/** Total number of pipeline steps (0–4). Step 3 may be skipped. */
const TOTAL_STEPS = 5;

export interface LoadingIndicatorProps {
  step: number;
  stepLabel: string;
  elapsedMs: number;
  visible: boolean;
}

function formatElapsed(ms: number): string {
  if (ms < 1000) return `${String(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function LoadingIndicator({
  step,
  stepLabel,
  elapsedMs,
  visible,
}: LoadingIndicatorProps) {
  if (!visible) return null;

  return (
    <div className={styles.wrapper}>
      <div className={styles.dots}>
        {Array.from({ length: TOTAL_STEPS }, (_, i) => {
          let dotClass: string | undefined;
          if (i < step) dotClass = styles.dotPast;
          else if (i === step) dotClass = styles.dotActive;
          else dotClass = styles.dotFuture;
          return <div key={i} className={dotClass ?? ""} />;
        })}
      </div>
      <div className={styles.meta}>
        <span className={styles.label}>{stepLabel}</span>
        <span className={styles.elapsed}>{formatElapsed(elapsedMs)}</span>
      </div>
    </div>
  );
}
