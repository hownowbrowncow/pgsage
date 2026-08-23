"use client";

import styles from "./LoadingIndicator.module.css";

const STEP_LABELS = [
  "Planning query\u2026",
  "Querying Census data\u2026",
  "Checking results\u2026",
] as const;

export interface LoadingIndicatorProps {
  step: 0 | 1 | 2;
  visible: boolean;
}

export function LoadingIndicator({ step, visible }: LoadingIndicatorProps) {
  if (!visible) return null;

  return (
    <div className={styles.wrapper}>
      <div className={styles.dots}>
        {([0, 1, 2] as const).map((i) => {
          let dotClass: string | undefined;
          if (i < step) dotClass = styles.dotPast;
          else if (i === step) dotClass = styles.dotActive;
          else dotClass = styles.dotFuture;
          return <div key={i} className={dotClass ?? ""} />;
        })}
      </div>
      <div className={styles.label}>{STEP_LABELS[step]}</div>
    </div>
  );
}
