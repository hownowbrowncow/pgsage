"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import styles from "./DemoConnector.module.css";

interface DemoConnectorProps {
  stageCount: number;
}

export function DemoConnector({ stageCount }: DemoConnectorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  // The line draws from top to bottom as you scroll through
  const pathLength = useTransform(scrollYProgress, [0.05, 0.95], [0, 1]);

  const nodes = Array.from({ length: stageCount + 1 }, (_, i) => i);

  return (
    <div ref={ref} className={styles.connector} aria-hidden>
      <svg
        className={styles.svg}
        viewBox="0 0 2 100"
        preserveAspectRatio="none"
      >
        {/* Static track line */}
        <line
          x1="1"
          y1="0"
          x2="1"
          y2="100"
          stroke="var(--demo-border)"
          strokeWidth="0.3"
        />
        {/* Animated fill line */}
        <motion.line
          x1="1"
          y1="0"
          x2="1"
          y2="100"
          stroke="var(--demo-accent)"
          strokeWidth="0.4"
          strokeLinecap="round"
          style={{ pathLength, opacity: 0.6 }}
        />
      </svg>

      {/* Stage nodes */}
      <div className={styles.nodes}>
        {nodes.map((i) => (
          <motion.div
            key={i}
            className={styles.node}
            initial={{ scale: 0, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={{ once: true, margin: "-20% 0px" }}
            transition={{ duration: 0.4, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </div>
    </div>
  );
}
