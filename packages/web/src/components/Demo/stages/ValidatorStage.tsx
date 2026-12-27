"use client";

import { motion } from "motion/react";
import { demoValidation } from "@/lib/demo/demo-data";
import styles from "./ValidatorStage.module.css";

interface Props {
  inView: boolean;
}

const checks = [
  {
    id: "ast",
    label: "AST Parse",
    sublabel: "pgsql-ast-parser",
    detail: "SELECT · single statement · no DDL",
    value: "PASS",
    delay: 0.2,
  },
  {
    id: "cost",
    label: "Cost Estimate",
    sublabel: "EXPLAIN (FORMAT JSON)",
    detail: `${demoValidation.cost.toFixed(0)} / ${(demoValidation.costLimit / 1000).toFixed(0)}K threshold`,
    value: `${demoValidation.estimatedRows} rows`,
    delay: 0.55,
  },
  {
    id: "exec",
    label: "Execution",
    sublabel: "read-only pool · 30s timeout",
    detail: `${demoValidation.executionMs}ms · LIMIT 500 injected`,
    value: "8 rows",
    delay: 0.9,
  },
];

export function ValidatorStage({ inView }: Props) {
  return (
    <div className={styles.root}>
      {checks.map((check) => (
        <motion.div
          key={check.id}
          className={styles.check}
          initial={{ opacity: 0, y: 20 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{
            duration: 0.45,
            delay: check.delay,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          <div className={styles.checkLeft}>
            <motion.div
              className={styles.checkIcon}
              initial={{ scale: 0 }}
              animate={inView ? { scale: 1 } : {}}
              transition={{
                type: "spring",
                stiffness: 280,
                damping: 18,
                delay: check.delay + 0.25,
              }}
            >
              ✓
            </motion.div>
            <div>
              <div className={styles.checkLabel}>{check.label}</div>
              <div className={styles.checkSublabel}>{check.sublabel}</div>
            </div>
          </div>

          <div className={styles.checkRight}>
            <motion.span
              className={styles.checkDetail}
              initial={{ opacity: 0 }}
              animate={inView ? { opacity: 1 } : {}}
              transition={{ delay: check.delay + 0.35, duration: 0.35 }}
            >
              {check.detail}
            </motion.span>
            <motion.span
              className={styles.checkValue}
              initial={{ opacity: 0 }}
              animate={inView ? { opacity: 1 } : {}}
              transition={{ delay: check.delay + 0.4, duration: 0.35 }}
            >
              {check.value}
            </motion.span>
          </div>
        </motion.div>
      ))}

      {/* Row stream preview */}
      <motion.div
        className={styles.rowsWrap}
        initial={{ opacity: 0, y: 16 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.5, delay: 1.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className={styles.rowsHeader}>
          <span className={styles.rowsTitle}>Result rows</span>
          <span className={styles.rowsCount}>8 returned</span>
        </div>
        <div className={styles.rowsTable}>
          <div className={styles.rowsHead}>
            <span>county_name</span>
            <span>estimate</span>
            <span>margin_error</span>
          </div>
          {[
            ["Fairfield County", "$115,000", "±$2,100"],
            ["Middlesex County", "$98,200", "±$3,400"],
            ["Tolland County", "$91,500", "±$2,800"],
          ].map(([county, est, moe], i) => (
            <motion.div
              key={county}
              className={styles.row}
              initial={{ opacity: 0, x: -12 }}
              animate={inView ? { opacity: 1, x: 0 } : {}}
              transition={{
                duration: 0.35,
                delay: 1.55 + i * 0.1,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <span>{county}</span>
              <span className={styles.mono}>{est}</span>
              <span className={`${styles.mono} ${styles.muted}`}>{moe}</span>
            </motion.div>
          ))}
          <div className={`${styles.row} ${styles.rowEllipsis}`}>
            <span>+ 5 more rows</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
