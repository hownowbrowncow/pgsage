"use client";

import type { GroupedBarData } from "@/lib/transform";
import styles from "./GroupedBarChart.module.css";

export function GroupedBarChart({ series1, series2, groups }: GroupedBarData) {
  return (
    <div className={styles.wrapper}>
      <div className={styles.legend}>
        <div className={styles.legendItem}>
          <div className={styles.swatch1} />
          <span>{series1}</span>
        </div>
        <div className={styles.legendItem}>
          <div className={styles.swatch2} />
          <span>{series2}</span>
        </div>
      </div>

      {groups.map((g, i) => (
        <div key={i} className={styles.group}>
          <span className={styles.label} title={g.label}>
            {g.label}
          </span>
          <div className={styles.bars}>
            <div className={styles.barRow}>
              <div className={styles.barTrack}>
                <div
                  className={styles.barFill1}
                  style={{ width: `${String(Math.max(g.pct1, 1))}%` }}
                />
              </div>
              <span className={styles.barValue}>{g.f1}</span>
            </div>
            <div className={styles.barRow}>
              <div className={styles.barTrack}>
                <div
                  className={styles.barFill2}
                  style={{ width: `${String(Math.max(g.pct2, 1))}%` }}
                />
              </div>
              <span className={styles.barValue}>{g.f2}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
