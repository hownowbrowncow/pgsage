"use client";

import type { BarData } from "@/lib/transform";
import styles from "./BarChart.module.css";

export function BarChart({ bars, moreCount }: BarData) {
  return (
    <div className={styles.wrapper}>
      {bars.map((b, i) => (
        <div key={i} className={styles.row}>
          <span className={styles.label} title={b.label}>
            {b.label}
          </span>
          <div className={styles.barTrack}>
            <div
              className={styles.barFill}
              style={{ width: `${String(Math.max(b.pct, 1))}%` }}
            />
          </div>
          <span className={styles.value}>{b.formatted}</span>
        </div>
      ))}
      {moreCount > 0 && (
        <div className={styles.more}>
          +{moreCount.toLocaleString("en-US")} more
        </div>
      )}
    </div>
  );
}
