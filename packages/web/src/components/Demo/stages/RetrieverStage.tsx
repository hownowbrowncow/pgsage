"use client";

import { motion } from "motion/react";
import { demoChunks, demoQuestion } from "@/lib/demo/demo-data";
import styles from "./RetrieverStage.module.css";

interface Props {
  inView: boolean;
}

const scoreColor = (score: number) => {
  if (score >= 0.92) return "#2e7d32";
  if (score >= 0.88) return "#1565c0";
  return "#6d4c41";
};

export function RetrieverStage({ inView }: Props) {
  return (
    <div className={styles.root}>
      {/* Question box */}
      <motion.div
        className={styles.question}
        initial={{ opacity: 0, y: 20 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className={styles.questionIcon}>?</span>
        <span className={styles.questionText}>{demoQuestion}</span>
      </motion.div>

      {/* Arrow + embedding label */}
      <motion.div
        className={styles.arrowRow}
        initial={{ opacity: 0 }}
        animate={inView ? { opacity: 1 } : {}}
        transition={{ duration: 0.4, delay: 0.3 }}
      >
        <div className={styles.arrowLine} />
        <span className={styles.arrowLabel}>Voyage AI · 1024-dim vector</span>
        <div className={styles.arrowHead} />
      </motion.div>

      {/* Schema chunks */}
      <div className={styles.chunks}>
        {demoChunks.map((chunk, i) => (
          <motion.div
            key={chunk.objectRef}
            className={styles.chunk}
            initial={{ opacity: 0, x: 40 }}
            animate={inView ? { opacity: 1, x: 0 } : {}}
            transition={{
              duration: 0.45,
              delay: 0.5 + i * 0.1,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <div className={styles.chunkHeader}>
              <span className={styles.chunkType}>{chunk.objectType}</span>
              <span className={styles.chunkRef}>{chunk.objectRef}</span>
              <motion.span
                className={styles.chunkScore}
                style={{ color: scoreColor(chunk.score) }}
                initial={{ opacity: 0 }}
                animate={inView ? { opacity: 1 } : {}}
                transition={{ delay: 0.7 + i * 0.1, duration: 0.3 }}
              >
                {chunk.score.toFixed(2)}
              </motion.span>
            </div>
            <p className={styles.chunkContent}>{chunk.content}</p>

            {/* Score bar */}
            <div className={styles.scoreTrack}>
              <motion.div
                className={styles.scoreBar}
                style={{ background: scoreColor(chunk.score) }}
                initial={{ width: "0%" }}
                animate={inView ? { width: `${chunk.score * 100}%` } : {}}
                transition={{
                  duration: 0.6,
                  delay: 0.65 + i * 0.1,
                  ease: [0.22, 1, 0.36, 1],
                }}
              />
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
