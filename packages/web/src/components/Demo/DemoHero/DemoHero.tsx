"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { demoQuestion, demoAnswer } from "@/lib/demo/demo-data";
import styles from "./DemoHero.module.css";

const STEPS = [
  { step: 0, label: "Searching schema…" },
  { step: 1, label: "Generating SQL…" },
  { step: 2, label: "Validating & executing…" },
  { step: 3, label: "Summarizing results…" },
];

export function DemoHero() {
  const [charCount, setCharCount] = useState(0);
  const [stepIndex, setStepIndex] = useState(-1);
  const [showAnswer, setShowAnswer] = useState(false);

  useEffect(() => {
    // Type the question
    const total = demoQuestion.length;
    let frame: number;
    const start = performance.now();
    const duration = 1400;

    const typeQuestion = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 2);
      setCharCount(Math.floor(eased * total));
      if (progress < 1) {
        frame = requestAnimationFrame(typeQuestion);
      } else {
        // Start pipeline steps
        STEPS.forEach((s, i) => {
          setTimeout(() => setStepIndex(i), 400 + i * 600);
        });
        setTimeout(() => setShowAnswer(true), 400 + STEPS.length * 600 + 300);
      }
    };
    frame = requestAnimationFrame(typeQuestion);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className={styles.hero}>
      {/* Eyebrow */}
      <motion.div
        className={styles.eyebrow}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        How pgsage works
      </motion.div>

      {/* Headline */}
      <motion.h1
        className={styles.headline}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      >
        Natural language,
        <br />
        <span className={styles.headlineAccent}>grounded SQL.</span>
      </motion.h1>

      <motion.p
        className={styles.sub}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        A 5-stage pipeline that retrieves schema context via pgvector,
        generates safe SQL with Claude, validates, executes, and explains —
        all in one call.
      </motion.p>

      {/* Live demo card */}
      <motion.div
        className={styles.card}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Question input */}
        <div className={styles.inputRow}>
          <span className={styles.inputIcon}>?</span>
          <span className={styles.inputText}>
            {demoQuestion.slice(0, charCount)}
            <span className={styles.cursor} />
          </span>
        </div>

        {/* Pipeline steps */}
        <div className={styles.steps}>
          {STEPS.map((s, i) => (
            <div
              key={s.step}
              className={`${styles.step} ${
                i < stepIndex
                  ? styles.stepDone
                  : i === stepIndex
                  ? styles.stepActive
                  : styles.stepPending
              }`}
            >
              <span className={styles.stepDot} />
              <span className={styles.stepLabel}>{s.label}</span>
            </div>
          ))}
        </div>

        {/* Answer */}
        {showAnswer && (
          <motion.div
            className={styles.answerRow}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className={styles.answerIcon}>✦</span>
            <span className={styles.answerText}>{demoAnswer}</span>
          </motion.div>
        )}
      </motion.div>

      {/* Scroll cue */}
      <motion.div
        className={styles.scrollCue}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.5, duration: 0.6 }}
      >
        <span>Scroll to explore the pipeline</span>
        <motion.div
          className={styles.scrollChevron}
          animate={{ y: [0, 6, 0] }}
          transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
        >
          ↓
        </motion.div>
      </motion.div>
    </div>
  );
}
