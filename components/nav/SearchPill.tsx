"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  AnimatePresence,
  LayoutGroup,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  type Transition,
} from "framer-motion";
import { duration, ease } from "@/components/motion/tokens";
import { Magnetic } from "@/components/motion/Magnetic";
import { TONE_TEXT, gmpText, toneOf } from "@/components/Gmp";
import { pct } from "@/lib/format";
import { featuredIpos, searchIpos, type SearchItem } from "@/lib/search";
import type { IpoStatus } from "@/lib/types";

const STATUS_BADGE: Record<IpoStatus, { label: string; cls: string }> = {
  open: { label: "Open", cls: "bg-gain-soft text-gain" },
  upcoming: { label: "Upcoming", cls: "bg-info-soft text-info" },
  closed: { label: "Closed", cls: "bg-warn-soft text-warn" },
  listed: { label: "Listed", cls: "bg-line text-muted" },
};

const EASE_IN_OUT = [0.45, 0, 0.55, 1] as const;
const DROPDOWN_SPRING = { type: "spring", stiffness: 420, damping: 32, mass: 0.85 } as const;
const HEIGHT_SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.85 } as const;
const LAYOUT_SPRING = { type: "spring", stiffness: 460, damping: 36, mass: 0.8 } as const;
const HIGHLIGHT_SPRING = { type: "spring", stiffness: 520, damping: 36, mass: 0.7 } as const;

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const rawTokens = query.trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return <>{text}</>;

  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const t of rawTokens) {
    const lower = t.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      tokens.push(t);
    }
  }
  tokens.sort((a, b) => b.length - a.length);

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark key={idx} className="search-match">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']"));
}

export interface SearchPillProps {
  items: SearchItem[];
  available?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  collapsedSize?: number;
  expandedWidth?: number;
  measured?: boolean;
  transition?: Transition;
}

export function SearchPill({
  items,
  available = true,
  open: controlledOpen,
  onOpenChange,
  collapsedSize = 52,
  expandedWidth = 340,
  transition,
}: SearchPillProps) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const listboxId = useId();

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const shouldResetRef = useRef(false);

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (onOpenChange) onOpenChange(next);
      else setInternalOpen(next);
    },
    [onOpenChange],
  );

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [activeSource, setActiveSource] = useState<"pointer" | "keyboard" | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [isPending, startTransition] = useTransition();

  const trimmed = deferredQuery.trim();
  const results = useMemo(() => searchIpos(items, deferredQuery, 8), [items, deferredQuery]);
  const quickItems = useMemo(() => featuredIpos(items, 4), [items]);
  const displayItems = trimmed.length > 0 ? results : quickItems;
  const isFiltering = query !== deferredQuery;

  const openSearch = useCallback(() => {
    if (shouldResetRef.current) {
      shouldResetRef.current = false;
      setQuery("");
      setActiveIndex(-1);
      setActiveSource(null);
    }
    setOpen(true);
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
  }, [setOpen]);

  const closeSearch = useCallback(
    (restoreFocus = true) => {
      shouldResetRef.current = true;
      setOpen(false);
      if (restoreFocus) {
        requestAnimationFrame(() => {
          triggerRef.current?.focus({ preventScroll: true });
        });
      }
    },
    [setOpen],
  );

  const selectItem = useCallback(
    (item: SearchItem) => {
      closeSearch(false);
      startTransition(() => {
        router.push(`/ipo/${item.slug}`);
      });
    },
    [closeSearch, router],
  );

  // Match Navbar's scroll-state glass density.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Global `/` shortcut to open search when not typing in another field.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (open || e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      openSearch();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, openSearch]);

  // Close on outside pointerdown or global Escape without blocking external clicks/navigation.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        closeSearch(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeSearch(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, closeSearch]);

  // Keep active option scrolled into view and prefetched.
  useEffect(() => {
    if (!open || activeIndex < 0 || activeIndex >= displayItems.length) return;
    const item = displayItems[activeIndex];
    router.prefetch(`/ipo/${item.slug}`);
    listRef.current?.querySelector<HTMLElement>("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, displayItems, router]);

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeSearch(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (displayItems.length === 0) return;
      setActiveSource("keyboard");
      setActiveIndex((i) => (i + 1) % displayItems.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (displayItems.length === 0) return;
      setActiveSource("keyboard");
      setActiveIndex((i) => (i <= 0 ? displayItems.length - 1 : i - 1));
      return;
    }
    if (e.key === "Home" && displayItems.length > 0) {
      e.preventDefault();
      setActiveSource("keyboard");
      setActiveIndex(0);
      return;
    }
    if (e.key === "End" && displayItems.length > 0) {
      e.preventDefault();
      setActiveSource("keyboard");
      setActiveIndex(displayItems.length - 1);
      return;
    }
    if (e.key === "Enter") {
      const target =
        activeIndex >= 0 && activeIndex < displayItems.length
          ? displayItems[activeIndex]
          : trimmed.length > 0 && results.length > 0
            ? results[0]
            : null;
      if (target) {
        e.preventDefault();
        selectItem(target);
      }
    }
  };

  const pillTransition: Transition = reduce
    ? { duration: 0 }
    : (transition ?? { type: "spring", stiffness: 320, damping: 24, mass: 0.9 });

  const activeOptionId =
    open && activeIndex >= 0 && activeIndex < displayItems.length ? `${listboxId}-${activeIndex}` : undefined;

  return (
    <motion.div
      ref={rootRef}
      initial={false}
      animate={{ width: open ? expandedWidth : collapsedSize }}
      transition={pillTransition}
      style={{ height: collapsedSize }}
      className="relative max-w-full shrink-0"
    >
      <Magnetic strength={open ? 0 : 6} className="!block h-full w-full">
      <div
        data-scrolled={scrolled}
        data-open={open}
        className="glass nav-glass search-glass relative flex h-full w-full items-center overflow-hidden rounded-full"
      >
        <button
          ref={triggerRef}
          type="button"
          tabIndex={open ? -1 : 0}
          aria-label={open ? "Focus search input" : "Search IPOs"}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => (open ? inputRef.current?.focus({ preventScroll: true }) : openSearch())}
          className={`hit relative z-10 grid aspect-square h-full shrink-0 place-items-center rounded-full transition-colors duration-200 ${
            open ? "text-accent" : "text-muted hover:text-fg active:scale-90"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="block"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>

        <motion.div
          initial={false}
          animate={{
            opacity: open ? 1 : 0,
            clipPath: open ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)",
          }}
          transition={
            reduce
              ? { duration: 0 }
              : {
                  duration: open ? duration.interactive : duration.micro,
                  ease: open ? ease.out : ease.exit,
                  delay: open ? 0.05 : 0,
                }
          }
          inert={!open}
          className="relative z-10 min-w-0 flex-1 pr-1"
        >
          <input
            ref={inputRef}
            type="search"
            size={1}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(-1);
              setActiveSource(null);
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Search IPOs…"
            role="combobox"
            aria-label="Search IPOs"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            className="w-full min-w-0 bg-transparent text-base text-fg placeholder:text-faint focus:outline-none sm:text-[0.9375rem] [&::-webkit-search-cancel-button]:hidden"
          />
        </motion.div>

        <motion.button
          type="button"
          inert={!open}
          aria-label="Close search"
          onClick={() => closeSearch(true)}
          initial={false}
          animate={{ opacity: open ? 1 : 0, scale: open ? 1 : 0.7 }}
          transition={
            reduce
              ? { duration: 0 }
              : { duration: duration.micro, ease: ease.out, delay: open ? 0.08 : 0 }
          }
          className="hit relative z-10 mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-line hover:text-fg active:scale-90"
        >
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </motion.button>
      </div>
      </Magnetic>

      <AnimatePresence
        onExitComplete={() => {
          if (!open && shouldResetRef.current) {
            shouldResetRef.current = false;
            setQuery("");
            setActiveIndex(-1);
            setActiveSource(null);
          }
        }}
      >
        {open && (
          <SearchDropdown
            reduce={Boolean(reduce)}
            collapsedSize={collapsedSize}
            expandedWidth={expandedWidth}
            trimmed={trimmed}
            results={results}
            quickItems={quickItems}
            displayItems={displayItems}
            available={available}
            itemsCount={items.length}
            isFiltering={isFiltering}
            isPending={isPending}
            listboxId={listboxId}
            activeIndex={activeIndex}
            setActiveIndex={setActiveIndex}
            activeSource={activeSource}
            setActiveSource={setActiveSource}
            selectItem={selectItem}
            listRef={listRef}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

interface SearchDropdownProps {
  reduce: boolean;
  collapsedSize: number;
  expandedWidth: number;
  trimmed: string;
  results: SearchItem[];
  quickItems: SearchItem[];
  displayItems: SearchItem[];
  available: boolean;
  itemsCount: number;
  isFiltering: boolean;
  isPending: boolean;
  listboxId: string;
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  activeSource: "pointer" | "keyboard" | null;
  setActiveSource: (source: "pointer" | "keyboard" | null) => void;
  selectItem: (item: SearchItem) => void;
  listRef: React.RefObject<HTMLUListElement | null>;
}

function SearchDropdown({
  reduce,
  collapsedSize,
  expandedWidth,
  trimmed,
  results,
  quickItems,
  displayItems,
  available,
  itemsCount,
  isFiltering,
  isPending,
  listboxId,
  activeIndex,
  setActiveIndex,
  activeSource,
  setActiveSource,
  selectItem,
  listRef,
}: SearchDropdownProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const heightMv = useMotionValue(0);
  const hasMeasuredRef = useRef(false);
  const lastTargetRef = useRef(0);
  const heightAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const [heightReady, setHeightReady] = useState(false);
  const [hasTyped, setHasTyped] = useState(trimmed.length > 0);

  if (trimmed.length > 0 && !hasTyped) {
    setHasTyped(true);
  }

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const updateHeight = () => {
      const maxH = Math.min(window.innerHeight * 0.6, 380);
      const target = Math.min(el.offsetHeight, maxH);

      if (!hasMeasuredRef.current) {
        heightMv.set(target);
        lastTargetRef.current = target;
        hasMeasuredRef.current = true;
        setHeightReady(true);
        return;
      }

      if (Math.abs(target - lastTargetRef.current) <= 0.5) return;
      lastTargetRef.current = target;

      heightAnimRef.current?.stop();
      if (reduce) {
        heightMv.set(target);
      } else {
        heightAnimRef.current = animate(heightMv, target, HEIGHT_SPRING);
      }
    };

    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => {
      ro.disconnect();
      heightAnimRef.current?.stop();
    };
  }, [heightMv, reduce]);

  const statusKey =
    !available && itemsCount === 0
      ? "unavailable"
      : (isFiltering || isPending) && displayItems.length === 0
        ? isPending
          ? "pending"
          : "searching"
        : trimmed.length > 0 && results.length === 0
          ? "empty"
          : "results";

  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.96 }}
      animate={
        reduce
          ? { opacity: 1, transition: { duration: 0.12 } }
          : {
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { ...DROPDOWN_SPRING, delay: 0.04 },
            }
      }
      exit={
        reduce
          ? { opacity: 0, transition: { duration: 0.1 } }
          : {
              opacity: 0,
              y: -6,
              scale: 0.96,
              pointerEvents: "none",
              transition: { duration: 0.16, ease: ease.out },
            }
      }
      style={{
        top: collapsedSize + 10,
        width: expandedWidth,
        maxWidth: "100%",
        transformOrigin: "top right",
      }}
      className="glass glass-float glass-panel search-results absolute right-0 z-30 overflow-hidden"
    >
      <div className="sr-only" aria-live="polite">
        {trimmed.length > 0
          ? `${results.length} ${results.length === 1 ? "IPO" : "IPOs"} found`
          : ""}
      </div>

      <AnimatePresence>
        {(isFiltering || isPending) && (
          <motion.div
            key="search-progress"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: duration.micro, ease: EASE_IN_OUT }}
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[1.5px] overflow-hidden"
          >
            <div className="search-progress-bar h-full w-full" />
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div style={{ height: heightReady ? heightMv : "auto" }} className="overflow-hidden">
        <div className="max-h-[min(60vh,380px)] overflow-y-auto">
          <div ref={contentRef} className="p-1.5">
            <AnimatePresence mode="popLayout" initial={false}>
              {statusKey === "unavailable" ? (
                <motion.p
                  key="unavailable"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: duration.micro, ease: EASE_IN_OUT }}
                  className="px-3.5 py-5 text-center text-sm text-faint"
                >
                  IPO data is temporarily unavailable.
                </motion.p>
              ) : statusKey === "pending" || statusKey === "searching" ? (
                <motion.p
                  key={statusKey}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: duration.micro, ease: EASE_IN_OUT }}
                  className="px-3.5 py-5 text-center text-sm text-faint"
                >
                  {isPending ? "Opening IPO…" : "Searching…"}
                </motion.p>
              ) : statusKey === "empty" ? (
                <motion.div
                  key="empty"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: duration.interactive, ease: EASE_IN_OUT }}
                  className="px-3.5 py-5 text-center"
                >
                  <p className="text-sm font-medium text-fg">
                    No IPOs found for &ldquo;{trimmed}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-faint">
                    Try another company or IPO name.
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key="results"
                  initial={false}
                  animate={{ opacity: isFiltering ? 0.72 : 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: duration.micro, ease: EASE_IN_OUT }}
                >
                  {trimmed.length === 0 && (
                    <motion.div
                      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: duration.micro, ease: ease.out }}
                      className="flex items-center justify-between px-3 pb-1.5 pt-1 text-xs text-faint"
                    >
                      <span>{quickItems.length > 0 ? "Open & upcoming" : "Search IPOs by company name"}</span>
                      <kbd className="hidden rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted sm:inline-block">
                        /
                      </kbd>
                    </motion.div>
                  )}

                  {displayItems.length > 0 && (
                    <LayoutGroup id={listboxId}>
                      <ul
                        ref={listRef}
                        id={listboxId}
                        role="listbox"
                        aria-label={trimmed.length > 0 ? "Matching IPOs" : "Open and upcoming IPOs"}
                        onPointerLeave={(e) => {
                          if (e.pointerType !== "touch" && activeSource === "pointer") {
                            setActiveIndex(-1);
                            setActiveSource(null);
                          }
                        }}
                        className="relative"
                      >
                        <AnimatePresence mode="popLayout" initial={false}>
                          {displayItems.map((item, i) => {
                            const active = i === activeIndex;
                            const badge = STATUS_BADGE[item.status];
                            const gmpTone = toneOf(item.gmp);
                            const enterDelay = reduce
                              ? 0
                              : hasTyped
                                ? Math.min(i, 5) * 0.016
                                : 0.03 + Math.min(i, 7) * 0.024;
                            return (
                              <motion.li
                                key={item.slug}
                                id={`${listboxId}-${i}`}
                                role="option"
                                aria-selected={active}
                                data-active={active ? "" : undefined}
                                data-source={active ? (activeSource ?? "pointer") : undefined}
                                layout={reduce ? false : "position"}
                                initial={
                                  reduce
                                    ? { opacity: 0 }
                                    : hasTyped
                                      ? { opacity: 0, y: 6, scale: 0.98 }
                                      : { opacity: 0, y: 6, scale: 0.985 }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={
                                  reduce
                                    ? { opacity: 0, transition: { duration: 0.08 } }
                                    : {
                                        opacity: 0,
                                        y: -4,
                                        scale: 0.96,
                                        pointerEvents: "none",
                                        transition: { duration: 0.14, ease: EASE_IN_OUT },
                                      }
                                }
                                transition={{
                                  layout: reduce ? { duration: 0 } : LAYOUT_SPRING,
                                  opacity: {
                                    duration: reduce ? 0.08 : hasTyped ? duration.micro : duration.interactive,
                                    ease: EASE_IN_OUT,
                                    delay: enterDelay,
                                  },
                                  y: {
                                    duration: hasTyped ? 0.18 : duration.interactive,
                                    ease: ease.out,
                                    delay: enterDelay,
                                  },
                                  scale: {
                                    duration: hasTyped ? 0.18 : duration.interactive,
                                    ease: ease.out,
                                    delay: enterDelay,
                                  },
                                }}
                                onPointerEnter={(e) => {
                                  if (e.pointerType === "touch") return;
                                  setActiveSource("pointer");
                                  setActiveIndex(i);
                                }}
                                onPointerMove={(e) => {
                                  if (e.pointerType === "touch") return;
                                  if (activeIndex !== i || activeSource !== "pointer") {
                                    setActiveSource("pointer");
                                    setActiveIndex(i);
                                  }
                                }}
                                onClick={() => selectItem(item)}
                                className="search-option relative z-10 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-fg"
                              >
                                {active && (
                                  <motion.span
                                    layoutId={`${listboxId}-highlight`}
                                    aria-hidden
                                    data-source={activeSource ?? "pointer"}
                                    initial={{ opacity: 0, scale: 0.985 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.985 }}
                                    transition={
                                      reduce
                                        ? { duration: 0.08 }
                                        : {
                                            layout: HIGHLIGHT_SPRING,
                                            opacity: { duration: duration.micro, ease: EASE_IN_OUT },
                                            scale: { duration: duration.micro, ease: ease.out },
                                          }
                                    }
                                    className="search-highlight pointer-events-none absolute inset-0 rounded-xl"
                                  >
                                    {activeSource === "keyboard" && (
                                      <motion.span
                                        initial={reduce ? { opacity: 0 } : { opacity: 0, scaleY: 0.4 }}
                                        animate={{ opacity: 1, scaleY: 1 }}
                                        transition={
                                          reduce ? { duration: 0.08 } : { duration: duration.micro, ease: ease.out }
                                        }
                                        className="absolute bottom-2 left-1 top-2 w-[2.5px] rounded-full bg-accent"
                                      />
                                    )}
                                  </motion.span>
                                )}

                                <div className="relative z-10 flex w-full items-center justify-between gap-3">
                                  <div className="search-option-lead min-w-0">
                                    <div className="truncate text-sm font-medium">
                                      <HighlightMatch text={item.name} query={trimmed} />
                                    </div>
                                    <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                                      <span className={`rounded-full px-2 py-0.5 font-semibold ${badge.cls}`}>
                                        {badge.label}
                                      </span>
                                      {item.board && (
                                        <span className="search-option-meta text-faint">
                                          {item.board === "SME" ? "SME" : "Mainboard"}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="search-option-trail flex shrink-0 items-center gap-2 text-right">
                                    {item.gmp !== null && (
                                      <div>
                                        <div className={`num text-sm font-semibold ${TONE_TEXT[gmpTone]}`}>
                                          {gmpText(item.gmp)}
                                        </div>
                                        {item.gmpPct !== null && (
                                          <div className="search-option-meta num text-[11px] text-faint">
                                            {pct(item.gmpPct)}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    <span
                                      aria-hidden
                                      className="search-option-arrow hidden w-4 justify-end font-mono text-xs text-muted sm:flex"
                                    >
                                      {activeSource === "keyboard" ? "↵" : "→"}
                                    </span>
                                  </div>
                                </div>
                              </motion.li>
                            );
                          })}
                        </AnimatePresence>
                      </ul>
                    </LayoutGroup>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
