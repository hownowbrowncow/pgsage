"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import styles from "./DemoParallax.module.css";

export function DemoParallax() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll();

  // Slow-moving background layer (0.92x scroll speed → moves 8% slower)
  const yFar = useTransform(scrollYProgress, [0, 1], ["0%", "-8%"]);
  // Medium layer
  const yMid = useTransform(scrollYProgress, [0, 1], ["0%", "-15%"]);

  return (
    <div ref={ref} className={styles.root} aria-hidden>
      {/* Far layer — very subtle dot grid */}
      <motion.div className={styles.layerFar} style={{ y: yFar }}>
        <div className={styles.dotGrid} />
      </motion.div>

      {/* Mid layer — large faint circles */}
      <motion.div className={styles.layerMid} style={{ y: yMid }}>
        <div className={`${styles.blob} ${styles.blob1}`} />
        <div className={`${styles.blob} ${styles.blob2}`} />
        <div className={`${styles.blob} ${styles.blob3}`} />
      </motion.div>
    </div>
  );
}
