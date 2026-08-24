"use client";

import { motion } from "motion/react";
import { demoRows, demoAnswer } from "@/lib/demo/demo-data";
import styles from "./ExplainerStage.module.css";

interface Props {
  inView: boolean;
}

const maxEstimate = Math.max(...demoRows.map((r) => r.estimate));

export function ExplainerStage({ inView }: Props) {
  return (
    <div className={styles.root}>
      {/* Model badge */}
      <motion.div
        className={styles.modelBadge}
        initial={{ opacity: 0, y: -10 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className={styles.modelDot} />
        <span>claude-sonnet-4-5 · prose summarization · capped at 20 rows</span>
      </motion.div>

      {/* Answer prose */}
      <motion.div
        className={styles.answer}
        initial={{ opacity: 0, y: 14 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.5, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className={styles.answerQuote}>"</span>
        {demoAnswer}
        <span className={styles.answerQuote}>"</span>
      </motion.div>

      {/* Bar chart — displayHint: "bar" */}
      <motion.div
        className={styles.chartWrap}
        initial={{ opacity: 0, y: 16 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.45, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className={styles.chartHeader}>
          <span className={styles.chartTitle}>Median Household Income by County · Connecticut</span>
          <span className={styles.chartHint}>displayHint: bar</span>
        </div>
        <div className={styles.bars}>
          {demoRows.map((row, i) => {
            const pct = (row.estimate / maxEstimate) * 100;
            return (
              <div key={row.county_name} className={styles.barRow}>
                <span className={styles.barLabel}>{row.county_name.replace(" County", "")}</span>
                <div className={styles.barTrack}>
                  <motion.div
                    className={styles.barFill}
                    style={i === 0 ? { background: "var(--demo-accent)" } : undefined}
                    initial={{ width: "0%" }}
                    animate={inView ? { width: `${pct}%` } : {}}
                    transition={{
                      duration: 0.7,
                      delay: 0.6 + i * 0.07,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  />
                </div>
                <motion.span
                  className={styles.barValue}
                  initial={{ opacity: 0 }}
                  animate={inView ? { opacity: 1 } : {}}
                  transition={{ delay: 0.85 + i * 0.07, duration: 0.3 }}
                >
                  ${(row.estimate / 1000).toFixed(0)}K
                </motion.span>
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
