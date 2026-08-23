"use client";

import type { StatRowData } from "@/lib/transform";
import styles from "./StatRow.module.css";

export function StatRow({ stats }: StatRowData) {
  return (
    <div className={styles.wrapper}>
      {stats.map((s, i) => (
        <div key={i} className={styles.stat}>
          <span className={styles.value}>{s.value}</span>
          <span className={styles.label}>{s.label}</span>
        </div>
      ))}
    </div>
  );
}
