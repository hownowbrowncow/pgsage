"use client";

import { useInView } from "motion/react";
import { useRef, useState, useEffect } from "react";

/**
 * Like motion's useInView, but once the element enters the viewport
 * the returned boolean stays true permanently — animations don't reverse
 * when scrolling back up.
 */
export function useInViewOnce() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, {
    once: true,
  });
  const [triggered, setTriggered] = useState(false);

  useEffect(() => {
    if (inView) setTriggered(true);
  }, [inView]);

  return { ref, inView: triggered };
}
