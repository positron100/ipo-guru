"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Navbar } from "@/components/nav/Navbar";
import { SearchPill } from "@/components/nav/SearchPill";
import { PANEL_SPRING, useIntroReady } from "@/components/motion/CardStagger";
import { ease } from "@/components/motion/tokens";
import type { SearchItem } from "@/lib/search";

interface Dims {
  isCompact: boolean;
  collapsedSearch: number;
  expandedSearch: number;
  collapsedNav: number;
  expandedNav: number;
  gap: number;
}

export function HeaderBar({
  name,
  items,
  available,
}: {
  name: string;
  items: SearchItem[];
  available: boolean;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [animated, setAnimated] = useState(false);
  const [dims, setDims] = useState<Dims | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const introReady = useIntroReady(reduce);

  const handleOpenChange = (next: boolean) => {
    setAnimated(true);
    setSearchOpen(next);
  };

  // Synchronized spring with subtle ~4% overshoot and clean settle; instant on initial mount/resize.
  const coordTransition =
    reduce || !animated
      ? { duration: 0 }
      : { type: "spring" as const, stiffness: 320, damping: 24, mass: 0.9 };

  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;

    const measure = () => {
      const rowWidth = el.clientWidth;
      if (!rowWidth) return;
      const isMobile = window.matchMedia("(max-width: 639px)").matches;
      const isCompact = isMobile || rowWidth < 820;
      const collapsedSearch = isMobile ? 44 : 52;
      const gap = isMobile ? 6 : 12;
      const collapsedNav = Math.min(896, Math.max(0, rowWidth - collapsedSearch - gap));

      let expandedNav = 0;
      let expandedSearch = Math.max(collapsedSearch, rowWidth);

      if (!isCompact) {
        expandedSearch = Math.min(340, Math.max(240, Math.round(rowWidth * 0.3)));
        expandedNav = Math.min(720, Math.max(580, rowWidth - expandedSearch - gap));
        if (expandedNav + gap + expandedSearch > rowWidth) {
          expandedSearch = Math.max(220, rowWidth - expandedNav - gap);
        }
      }

      setDims((prev) =>
        prev &&
        prev.isCompact === isCompact &&
        prev.collapsedSearch === collapsedSearch &&
        prev.expandedSearch === expandedSearch &&
        prev.collapsedNav === collapsedNav &&
        prev.expandedNav === expandedNav &&
        prev.gap === gap
          ? prev
          : { isCompact, collapsedSearch, expandedSearch, collapsedNav, expandedNav, gap },
      );
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const navAnimate = dims
    ? {
        width: searchOpen ? dims.expandedNav : dims.collapsedNav,
        marginRight: dims.isCompact && searchOpen ? 0 : dims.gap,
        opacity: dims.isCompact && searchOpen ? 0 : 1,
        x: dims.isCompact && searchOpen ? -12 : 0,
      }
    : {
        width: "100%",
        marginRight: 12,
        opacity: 1,
        x: 0,
      };

  return (
    <header className="fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 px-4 sm:top-4 sm:px-8 lg:px-12 2xl:px-16">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: -14, scale: 0.94 }}
        animate={introReady ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: -14, scale: 0.94 }}
        transition={
          reduce
            ? { duration: 0 }
            : {
                scale: PANEL_SPRING,
                y: PANEL_SPRING,
                opacity: { duration: 0.25, ease: ease.out },
              }
        }
      >
        <div ref={rowRef} className="mx-auto flex w-full max-w-[1184px] items-center justify-center">
        <motion.div
          initial={false}
          animate={navAnimate}
          transition={coordTransition}
          inert={Boolean(dims?.isCompact && searchOpen)}
          className={`relative min-w-0 max-w-4xl ${dims ? "shrink-0" : "shrink"} ${
            dims?.isCompact && searchOpen ? "overflow-hidden" : ""
          }`}
        >
          <Navbar name={name} />
        </motion.div>

        <SearchPill
          items={items}
          available={available}
          open={searchOpen}
          onOpenChange={handleOpenChange}
          collapsedSize={dims?.collapsedSearch ?? 52}
          expandedWidth={dims?.expandedSearch ?? 340}
          transition={coordTransition}
        />
        </div>
      </motion.div>
    </header>
  );
}
