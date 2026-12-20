"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type Variants } from "framer-motion";
import { ease } from "@/components/motion/tokens";

export const BOUNCE_SPRING = { type: "spring", stiffness: 540, damping: 18, mass: 0.75 } as const;
export const PANEL_SPRING = { type: "spring", stiffness: 480, damping: 20, mass: 0.75 } as const;

const InViewScrollContext = createContext(false);

function useNativeMobileScroll(): boolean {
  const [native, setNative] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px), (hover: none)");
    const supported = CSS.supports("animation-timeline", "view()");
    const sync = () => setNative(mq.matches && supported);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return native;
}

/**
 * Spring-damped scroll-scrubbed reveal for cards: uses GPU-composited CSS `animation-timeline: view()`
 * on mobile/touch devices, and Framer Motion `useScroll` + `useSpring` on desktop.
 */
function MobileScrollSpring({ children, className = "" }: { children: ReactNode; className?: string }) {
  const native = useNativeMobileScroll();
  if (native) {
    return <div className={`scroll-card ${className}`}>{children}</div>;
  }
  return <DesktopScrollSpring className={className}>{children}</DesktopScrollSpring>;
}

function DesktopScrollSpring({ children, className = "" }: { children: ReactNode; className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: wrapRef,
    offset: ["start end", "end start"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 22, mass: 0.8, restDelta: 0.0005 });
  const stops = [0, 0.08, 0.15, 0.24, 0.76, 0.85, 0.92, 1];
  const y = useTransform(smooth, stops, [36, 20, 8, 0, 0, -8, -18, -32]);
  const scale = useTransform(smooth, stops, [0.9, 0.94, 0.975, 1, 1, 0.975, 0.94, 0.9]);
  const rotateX = useTransform(smooth, stops, [12, 6.5, 2.5, 0, 0, -2.5, -6.5, -12]);
  const rotate = useTransform(smooth, stops, [-2, -1.1, -0.4, 0, 0, 0.4, 1.1, 2]);
  const opacity = useTransform(smooth, stops, [0.35, 0.68, 0.92, 1, 1, 0.92, 0.68, 0.35]);

  return (
    <div ref={wrapRef} className={className} style={{ perspective: 800 }}>
      <motion.div className="h-full w-full" style={{ y, scale, rotateX, rotate, opacity, transformOrigin: "center center" }}>
        {children}
      </motion.div>
    </div>
  );
}

/**
 * Staggered card entrance with crisp elastic spring overshoot (~1.023x) and fast settle,
 * synchronized with IntroOverlay so cards bounce in right after the reveal completes.
 */
export const cardBounceItem: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.89, rotate: -0.5 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    rotate: 0,
    transition: {
      scale: BOUNCE_SPRING,
      y: BOUNCE_SPRING,
      rotate: BOUNCE_SPRING,
      opacity: { duration: 0.22, ease: ease.out },
    },
  },
};

export const cardBounceFlatItem: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.92 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      scale: PANEL_SPRING,
      y: PANEL_SPRING,
      opacity: { duration: 0.22, ease: ease.out },
    },
  },
};

const reducedItem: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.14 } },
};

// Module-level singleton coordinator so all mounted components share one observer/listener
// while the intro overlay is playing, then fire together in a single rAF batch.
const introSubscribers = new Set<() => void>();
let introListening = false;
let introFlushRaf = 0;

function flushIntroSubscribers() {
  if (introFlushRaf) return;
  introFlushRaf = window.requestAnimationFrame(() => {
    introFlushRaf = 0;
    const cbs = Array.from(introSubscribers);
    introSubscribers.clear();
    for (const cb of cbs) cb();
  });
}

const INTRO_OPEN_AT_MS = 1250;
const INTRO_REVEAL_LEAD_MS = 550;

function subscribeIntroDone(cb: () => void): () => void {
  introSubscribers.add(cb);

  if (!introListening) {
    introListening = true;
    const doc = document.documentElement;
    const overlay = document.querySelector<HTMLElement>(".intro-overlay");
    let leadTimer = 0;

    const cleanup = () => {
      introListening = false;
      window.clearTimeout(leadTimer);
      overlay?.removeEventListener("animationstart", onAnimationStart);
      overlay?.removeEventListener("animationend", onAnimationEnd);
      observer.disconnect();
    };

    const finish = () => {
      cleanup();
      flushIntroSubscribers();
    };

    const onAnimationStart = (e: AnimationEvent) => {
      if (e.target === overlay && e.animationName === "intro-open") {
        window.clearTimeout(leadTimer);
        leadTimer = window.setTimeout(finish, INTRO_REVEAL_LEAD_MS);
      }
    };

    const onAnimationEnd = (e: AnimationEvent) => {
      if (e.target === overlay && (e.animationName === "intro-open" || e.animationName === "intro-gone")) {
        finish();
      }
    };

    const observer = new MutationObserver(() => {
      if (doc.dataset.intro !== "play") {
        finish();
      }
    });

    if (overlay && window.getComputedStyle(overlay).visibility === "hidden") {
      finish();
    } else {
      overlay?.addEventListener("animationstart", onAnimationStart);
      overlay?.addEventListener("animationend", onAnimationEnd);
      observer.observe(doc, { attributes: true, attributeFilter: ["data-intro"] });

      if (performance.now() >= INTRO_OPEN_AT_MS) {
        const remaining = Math.max(0, INTRO_OPEN_AT_MS + INTRO_REVEAL_LEAD_MS - performance.now());
        leadTimer = window.setTimeout(finish, remaining);
      }
    }
  }

  return () => {
    introSubscribers.delete(cb);
  };
}

export function useIntroReady(reduce: boolean | null): boolean {
  const [ready, setReady] = useState(Boolean(reduce));

  useEffect(() => {
    if (reduce) return;
    const doc = document.documentElement;
    let raf = 0;

    if (doc.dataset.intro !== "play") {
      raf = window.requestAnimationFrame(() => setReady(true));
      return () => window.cancelAnimationFrame(raf);
    }

    return subscribeIntroDone(() => setReady(true));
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

    let io: IntersectionObserver | null = null;
    const raf = window.requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.98 && r.bottom > 0) {
        setVisible(true);
        return;
      }

      io = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting) {
            setVisible(true);
            io?.disconnect();
          }
        },
        { threshold: 0.05, rootMargin: "0px 0px -4% 0px" },
      );
      io.observe(el);
    });

    return () => {
      window.cancelAnimationFrame(raf);
      io?.disconnect();
    };
  }, [reduce, inView, introReady, visible, ref]);

  return Boolean(reduce) || (introReady && (!inView || visible));
}

/**
 * Wraps any standalone card with the mobile scroll-scrubbed spring + tilt effect,
 * rendering children directly on desktop or reduced motion.
 */
export function MobileCardScroll({ children, className = "" }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <>{children}</>;
  return <MobileScrollSpring className={className}>{children}</MobileScrollSpring>;
}

export function CardStagger({
  children,
  className = "",
  gap = 0.04,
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
    <InViewScrollContext.Provider value={inView}>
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
    </InViewScrollContext.Provider>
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
  const parentInView = useContext(InViewScrollContext);
  const [settled, setSettled] = useState(Boolean(reduce));

  if (!reduce && (parentInView || tilt)) {
    return <MobileScrollSpring className={`h-full ${className}`}>{children}</MobileScrollSpring>;
  }

  return (
    <motion.div
      className={`h-full ${className}`}
      variants={reduce ? reducedItem : tilt ? cardBounceItem : cardBounceFlatItem}
      style={reduce ? undefined : { willChange: settled ? "auto" : "transform, opacity" }}
      onAnimationComplete={(def) => {
        if (def === "visible" && !settled) setSettled(true);
      }}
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
  y = 14,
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
  const scrollMode = Boolean(!reduce && (inView || tilt));
  const triggered = useEntranceReady(reduce, inView && !scrollMode, ref);
  const [settled, setSettled] = useState(Boolean(reduce));
  const springCfg = tilt ? BOUNCE_SPRING : PANEL_SPRING;

  if (scrollMode) {
    return <MobileScrollSpring className={className}>{children}</MobileScrollSpring>;
  }

  return (
    <motion.div
      ref={ref}
      className={className}
      style={reduce ? undefined : { willChange: settled ? "auto" : "transform, opacity" }}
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
              opacity: { duration: 0.22, ease: ease.out, delay },
            }
      }
      onAnimationComplete={() => {
        if (triggered && !settled) setSettled(true);
      }}
    >
      {children}
    </motion.div>
  );
}
