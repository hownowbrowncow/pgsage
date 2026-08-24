"use client";

import { motion } from "motion/react";
import { demoCorrectionAttempt } from "@/lib/demo/demo-data";
import styles from "./CorrectorStage.module.css";

interface Props {
  inView: boolean;
}

export function CorrectorStage({ inView }: Props) {
  return (
    <div className={styles.root}>
      {/* Attempt 1 — bad SQL with error */}
      <motion.div
        className={styles.attempt}
        initial={{ opacity: 0, y: 20 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className={styles.attemptHeader}>
          <span className={styles.attemptBadge} data-status="fail">Attempt 1</span>
          <span className={styles.attemptLabel}>Initial plan</span>
        </div>
        <pre className={styles.badSql}>{demoCorrectionAttempt.badSql}</pre>
        <motion.div
          className={styles.error}
          initial={{ opacity: 0, height: 0 }}
          animate={inView ? { opacity: 1, height: "auto" } : {}}
          transition={{ duration: 0.4, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className={styles.errorIcon}>✕</span>
          <span className={styles.errorText}>{demoCorrectionAttempt.error}</span>
        </motion.div>
      </motion.div>

      {/* Loop arrow */}
      <motion.div
        className={styles.loopRow}
        initial={{ opacity: 0 }}
        animate={inView ? { opacity: 1 } : {}}
        transition={{ delay: 0.9, duration: 0.4 }}
      >
        <div className={styles.loopLine} />
        <span className={styles.loopLabel}>error context → re-plan</span>
        <div className={styles.loopArrow}>↺</div>
      </motion.div>

      {/* Attempt 2 — fixed SQL */}
      <motion.div
        className={styles.attempt}
        data-success
        initial={{ opacity: 0, y: 20 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.5, delay: 1.1, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className={styles.attemptHeader}>
          <span className={styles.attemptBadge} data-status="pass">Attempt 2</span>
          <span className={styles.attemptLabel}>Corrected plan</span>
        </div>
        <pre className={styles.goodSql}>
          {demoCorrectionAttempt.fixedSql.slice(0, 200)}…
        </pre>
        <motion.div
          className={styles.success}
          initial={{ opacity: 0 }}
          animate={inView ? { opacity: 1 } : {}}
          transition={{ delay: 1.55, duration: 0.35 }}
        >
          <span className={styles.successIcon}>✓</span>
          <span>Query executed · 8 rows returned</span>
        </motion.div>
      </motion.div>

      {/* Budget indicator */}
      <motion.div
        className={styles.budget}
        initial={{ opacity: 0 }}
        animate={inView ? { opacity: 1 } : {}}
        transition={{ delay: 1.9, duration: 0.4 }}
      >
        <span className={styles.budgetLabel}>Retry budget</span>
        <div className={styles.budgetDots}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={styles.budgetDot}
              data-used={i < 1 ? "true" : "false"}
            />
          ))}
        </div>
        <span className={styles.budgetText}>1 of 3 retries used</span>
      </motion.div>
    </div>
  );
}
