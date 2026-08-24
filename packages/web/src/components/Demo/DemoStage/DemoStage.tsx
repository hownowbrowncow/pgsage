"use client";

import { useRef } from "react";
import { motion, useInView } from "motion/react";
import styles from "./DemoStage.module.css";

interface DemoStageProps {
  index: number;
  label: string;
  title: string;
  children: (inView: boolean) => React.ReactNode;
  explanation: (inView: boolean) => React.ReactNode;
  reverse?: boolean;
}

export function DemoStage({
  index,
  label,
  title,
  children,
  explanation,
  reverse = false,
}: DemoStageProps) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const inView = useInView(triggerRef, { once: true, margin: "-15% 0px -15% 0px" });

  return (
    <section className={styles.section}>
      {/* Scroll runway — the content pins inside this tall container */}
      <div className={styles.runway}>
        {/* Trigger sentinel — placed at 30% down the runway so animation
            fires after the user has scrolled meaningfully into the section */}
        <div ref={triggerRef} className={styles.trigger} />

        <div className={styles.sticky}>
          <div className={styles.badge}>
            <span className={styles.badgeNum}>{String(index).padStart(2, "0")}</span>
            <span className={styles.badgeLabel}>{label}</span>
          </div>

          <h2 className={styles.title}>{title}</h2>

          <div className={`${styles.columns} ${reverse ? styles.reverse : ""}`}>
            <div className={styles.animation}>{children(inView)}</div>
            <div className={styles.explanation}>{explanation(inView)}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Explanation building blocks ──────────────────────────────────────────────

interface ExplainItemProps {
  inView: boolean;
  delay?: number;
  children: React.ReactNode;
}

export function ExplainBlock({ inView, delay = 0, children }: ExplainItemProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function ExplainHeading({
  inView,
  delay = 0,
  children,
}: ExplainItemProps) {
  return (
    <motion.h3
      className={styles.explainHeading}
      initial={{ opacity: 0, y: 14 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.h3>
  );
}

export function ExplainText({ inView, delay = 0, children }: ExplainItemProps) {
  return (
    <motion.p
      className={styles.explainText}
      initial={{ opacity: 0, y: 14 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.p>
  );
}

interface ExplainPillsProps {
  inView: boolean;
  baseDelay?: number;
  items: { label: string; value: string }[];
}

export function ExplainPills({ inView, baseDelay = 0, items }: ExplainPillsProps) {
  return (
    <div className={styles.pills}>
      {items.map((item, i) => (
        <motion.div
          key={item.label}
          className={styles.pill}
          initial={{ opacity: 0, scale: 0.88 }}
          animate={inView ? { opacity: 1, scale: 1 } : {}}
          transition={{
            duration: 0.38,
            delay: baseDelay + i * 0.08,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          <span className={styles.pillLabel}>{item.label}</span>
          <span className={styles.pillValue}>{item.value}</span>
        </motion.div>
      ))}
    </div>
  );
}

interface ExplainCodeProps {
  inView: boolean;
  delay?: number;
  children: string;
}

export function ExplainCode({ inView, delay = 0, children }: ExplainCodeProps) {
  return (
    <motion.pre
      className={styles.explainCode}
      initial={{ opacity: 0, y: 10 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <code>{children}</code>
    </motion.pre>
  );
}
