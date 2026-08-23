"use client";

import type { BigNumberData } from "@/lib/transform";
import styles from "./BigNumber.module.css";

export function BigNumber({ value, moe, label }: BigNumberData) {
  return (
    <div className={styles.wrapper}>
      <div className={styles.row}>
        <span className={styles.value}>{value}</span>
        {moe && <span className={styles.moe}>{moe}</span>}
      </div>
      <div className={styles.label}>{label}</div>
    </div>
  );
}
