"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { demoSql, demoAssumptions } from "@/lib/demo/demo-data";
import styles from "./PlannerStage.module.css";

interface Props {
  inView: boolean;
}

// Simple SQL syntax highlighter — returns spans with classes
function highlight(sql: string): React.ReactNode[] {
  const keywords = /\b(SELECT|FROM|JOIN|ON|WHERE|AND|ORDER BY|LIMIT|AS|DESC|ASC|INNER|LEFT|RIGHT|GROUP BY|HAVING|WITH|DISTINCT|NULL|NOT|IN|BETWEEN|LIKE|IS)\b/gi;
  const strings = /'[^']*'/g;
  const nums = /\b\d+\.?\d*\b/g;
  const comments = /--.*$/gm;
  const schema = /\b(public)\b\./g;

  // Tokenize
  const tokens: { type: string; value: string; index: number }[] = [];
  let match: RegExpExecArray | null;

  const re = new RegExp(
    `(${keywords.source})|(${strings.source})|(${nums.source})|(${comments.source})|(${schema.source})`,
    "gim"
  );

  while ((match = re.exec(sql)) !== null) {
    const [, kw, str, num, cmt, sc] = match;
    const type = kw ? "kw" : str ? "str" : num ? "num" : cmt ? "cmt" : sc ? "sc" : "plain";
    tokens.push({ type, value: match[0], index: match.index });
  }

  if (tokens.length === 0) return [sql];

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  tokens.forEach((tok, i) => {
    if (tok.index > cursor) {
      parts.push(sql.slice(cursor, tok.index));
    }
    parts.push(
      <span key={i} className={styles[`tok_${tok.type}`]}>
        {tok.value}
      </span>
    );
    cursor = tok.index + tok.value.length;
  });
  if (cursor < sql.length) parts.push(sql.slice(cursor));
  return parts;
}

export function PlannerStage({ inView }: Props) {
  const [revealedChars, setRevealedChars] = useState(0);
  const total = demoSql.length;

  useEffect(() => {
    if (!inView) return;
    let frame: number;
    const start = performance.now();
    const duration = 2200; // ms to type the whole SQL

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out so it slows near the end
      const eased = 1 - Math.pow(1 - progress, 2);
      setRevealedChars(Math.floor(eased * total));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, total]);

  const visibleSql = demoSql.slice(0, revealedChars);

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
        <span>claude-sonnet-4-5 · structured output via Zod</span>
      </motion.div>

      {/* SQL code block */}
      <motion.div
        className={styles.codeWrap}
        initial={{ opacity: 0, y: 16 }}
        animate={inView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.45, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className={styles.codeHeader}>
          <div className={styles.dots}>
            <span /><span /><span />
          </div>
          <span className={styles.codeLang}>SQL</span>
        </div>
        <pre className={styles.code}>
          <code>
            {highlight(visibleSql)}
            {revealedChars < total && (
              <span className={styles.cursor}>▋</span>
            )}
          </code>
        </pre>
      </motion.div>

      {/* Assumptions */}
      <div className={styles.assumptions}>
        {demoAssumptions.map((a, i) => (
          <motion.div
            key={i}
            className={styles.assumption}
            initial={{ opacity: 0, x: -16 }}
            animate={inView ? { opacity: 1, x: 0 } : {}}
            transition={{
              duration: 0.4,
              delay: 1.4 + i * 0.15,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <span className={styles.assumptionBullet}>→</span>
            <span>{a}</span>
          </motion.div>
        ))}
      </div>

      {/* displayHint chip */}
      <motion.div
        className={styles.hintRow}
        initial={{ opacity: 0 }}
        animate={inView ? { opacity: 1 } : {}}
        transition={{ delay: 2.0, duration: 0.4 }}
      >
        <span className={styles.hintLabel}>displayHint</span>
        <span className={styles.hintValue}>bar</span>
      </motion.div>
    </div>
  );
}
