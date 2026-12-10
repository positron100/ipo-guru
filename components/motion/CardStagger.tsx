"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { ease } from "@/components/motion/tokens";

export const BOUNCE_SPRING = { type: "spring", stiffness: 380, damping: 14, mass: 0.9 } as const;
export const PANEL_SPRING = { type: "spring", stiffness: 340, damping: 15, mass: 0.85 } as const;

/**
 * Staggered card entrance with elastic spring overshoot (~1.03x) and natural settle,
 * synchronized with IntroOverlay so cards bounce in as the page is uncovered.
 */
export const cardBounceItem: Variants = {
  hidden: { opacity: 0, y: 20, scale: 0.9, rotate: -0.6 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    rotate: 0,
    transition: {
      scale: BOUNCE_SPRING,
      y: BOUNCE_SPRING,
      rotate: BOUNCE_SPRING,
      opacity: { duration: 0.28, ease: ease.out },
    },
  },
};

export const cardBounceFlatItem: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.92 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      scale: PANEL_SPRING,
      y: PANEL_SPRING,
      opacity: { duration: 0.28, ease: ease.out },
    },
  },
};

const reducedItem: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.14 } },
};

export function useIntroReady(reduce: boolean | null): boolean {
  const [ready, setReady] = useState(Boolean(reduce));

  useEffect(() => {
    if (reduce) return;
    const doc = document.documentElement;
    let raf = 0;
    let timer = 0;

    const trigger = () => {
      raf = window.requestAnimationFrame(() => setReady(true));
    };

    if (doc.dataset.intro !== "play") {
      trigger();
      return () => window.cancelAnimationFrame(raf);
    }

    const waitMs = Math.max(0, 1450 - performance.now());
    timer = window.setTimeout(trigger, waitMs);

    const observer = new MutationObserver(() => {
      if (doc.dataset.intro !== "play") {
        window.clearTimeout(timer);
        trigger();
      }
    });
    observer.observe(doc, { attributes: true, attributeFilter: ["data-intro"] });

    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [reduce]);

  return Boolean(reduce) || ready;
}

function useEntranceReady(
  reduce: boolean | null,
  inView: boolean,
  ref: RefObject<HTMLElement | null>,
): boolean {
  const introReady = useIntroReady(reduce);
  const [visible, setVisible] = useState(Boolean(reduce) || !inView);

  useEffect(() => {
    if (reduce || !inView || !introReady || visible) return;
    const el = ref.current;
    if (!el) return;

    const r = el.getBoundingClientRect();
    if (r.top < window.innerHeight * 0.98 && r.bottom > 0) {
      const raf = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(raf);
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: "0px 0px -4% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduce, inView, introReady, visible, ref]);

  return Boolean(reduce) || (introReady && (!inView || visible));
}

export function CardStagger({
  children,
  className = "",
  gap = 0.06,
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
  const ref = useRef<HTMLDivElement>(null);
  const triggered = useEntranceReady(reduce, inView, ref);

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={reduce ? false : "hidden"}
      animate={triggered ? "visible" : "hidden"}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: gap, delayChildren: delay } },
      }}
    >
      {children}
    </motion.div>
  );
}

export function CardItem({
  children,
  className = "",
  tilt = true,
}: {
  children: ReactNode;
  className?: string;
  tilt?: boolean;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`h-full ${className}`}
      variants={reduce ? reducedItem : tilt ? cardBounceItem : cardBounceFlatItem}
    >
      {children}
    </motion.div>
  );
}

export function CardPop({
  children,
  className = "",
  delay = 0,
  inView = false,
  y = 18,
  scale = 0.91,
  tilt = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  inView?: boolean;
  y?: number;
  scale?: number;
  tilt?: boolean;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const triggered = useEntranceReady(reduce, inView, ref);
  const springCfg = tilt ? BOUNCE_SPRING : PANEL_SPRING;

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={
        reduce
          ? { opacity: 0 }
          : { opacity: 0, y, scale, ...(tilt ? { rotate: -0.5 } : {}) }
      }
      animate={
        reduce
          ? { opacity: 1, transition: { duration: 0.14 } }
          : triggered
            ? { opacity: 1, y: 0, scale: 1, ...(tilt ? { rotate: 0 } : {}) }
            : { opacity: 0, y, scale, ...(tilt ? { rotate: -0.5 } : {}) }
      }
      transition={
        reduce
          ? { duration: 0.14 }
          : {
              scale: { ...springCfg, delay },
              y: { ...springCfg, delay },
              ...(tilt ? { rotate: { ...springCfg, delay } } : {}),
              opacity: { duration: 0.28, ease: ease.out, delay },
            }
      }
    >
      {children}
    </motion.div>
  );
}
