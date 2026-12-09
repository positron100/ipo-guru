"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { ease } from "@/components/motion/tokens";

/**
 * Staggered card entrance modeled on MailPilot's Stagger / Reveal pattern,
 * synchronized with IntroOverlay so cards bounce in as the page is uncovered.
 */
export const cardBounceItem: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      y: { type: "spring", stiffness: 290, damping: 18, mass: 0.85 },
      opacity: { duration: 0.36, ease: ease.out },
    },
  },
};

function useIntroReady(reduce: boolean | null): boolean {
  const [ready, setReady] = useState(Boolean(reduce));

  useEffect(() => {
    if (reduce) return;
    const doc = document.documentElement;
    const waitMs = doc.dataset.intro !== "play" ? 0 : Math.max(0, 1450 - performance.now());
    const timer = window.setTimeout(() => setReady(true), waitMs);
    const observer = new MutationObserver(() => {
      if (doc.dataset.intro !== "play") {
        window.clearTimeout(timer);
        setReady(true);
      }
    });
    observer.observe(doc, { attributes: true, attributeFilter: ["data-intro"] });

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [reduce]);

  return Boolean(reduce) || ready;
}

export function CardStagger({
  children,
  className = "",
  gap = 0.08,
  delay = 0,
  inView = false,
}: {
  children: ReactNode;
  className?: string;
  gap?: number;
  delay?: number;
  inView?: boolean;
}) {
  const reduce = useReducedMotion();
  const ready = useIntroReady(reduce);

  return (
    <motion.div
      className={className}
      initial={reduce ? false : "hidden"}
      animate={inView ? undefined : ready ? "visible" : "hidden"}
      whileInView={inView && ready && !reduce ? "visible" : undefined}
      viewport={inView ? { once: true, amount: 0.1 } : undefined}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: gap, delayChildren: delay } },
      }}
    >
      {children}
    </motion.div>
  );
}

export function CardItem({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={`h-full ${className}`} variants={cardBounceItem}>
      {children}
    </motion.div>
  );
}

export function CardPop({
  children,
  className = "",
  delay = 0,
  inView = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  inView?: boolean;
}) {
  const reduce = useReducedMotion();
  const ready = useIntroReady(reduce);

  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 20 }}
      animate={inView ? undefined : ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
      whileInView={inView && ready && !reduce ? { opacity: 1, y: 0 } : undefined}
      viewport={inView ? { once: true, amount: 0.1 } : undefined}
      transition={{
        y: { type: "spring", stiffness: 290, damping: 18, mass: 0.85, delay },
        opacity: { duration: 0.36, ease: ease.out, delay },
      }}
    >
      {children}
    </motion.div>
  );
}
