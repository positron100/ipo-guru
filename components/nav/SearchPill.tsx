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
import { AnimatePresence, motion, useReducedMotion, type Transition } from "framer-motion";
import { duration, ease } from "@/components/motion/tokens";
import { LiquidIndicator } from "@/components/motion/Liquid";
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
  const trackRef = useRef<HTMLDivElement>(null);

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
  const [scrolled, setScrolled] = useState(false);
  const [isPending, startTransition] = useTransition();

  const trimmed = deferredQuery.trim();
  const results = useMemo(() => searchIpos(items, deferredQuery, 8), [items, deferredQuery]);
  const quickItems = useMemo(() => featuredIpos(items, 4), [items]);
  const displayItems = trimmed.length > 0 ? results : quickItems;
  const isFiltering = query !== deferredQuery;

  const openSearch = useCallback(() => {
    setOpen(true);
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
  }, [setOpen]);

  const closeSearch = useCallback(
    (restoreFocus = true) => {
      setOpen(false);
      setQuery("");
      setActiveIndex(-1);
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
    listRef.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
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
      setActiveIndex((i) => (i + 1) % displayItems.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (displayItems.length === 0) return;
      setActiveIndex((i) => (i <= 0 ? displayItems.length - 1 : i - 1));
      return;
    }
    if (e.key === "Home" && displayItems.length > 0) {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (e.key === "End" && displayItems.length > 0) {
      e.preventDefault();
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

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduce ? { opacity: 1 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: reduce
                ? { duration: 0 }
                : { type: "spring", stiffness: 360, damping: 28, delay: 0.06 },
            }}
            exit={
              reduce
                ? { opacity: 0 }
                : { opacity: 0, y: -4, scale: 0.98, transition: { duration: duration.micro, ease: ease.exit } }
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

            <div className="max-h-[min(60vh,380px)] overflow-y-auto p-1.5">
              {!available && items.length === 0 ? (
                <p className="px-3.5 py-5 text-center text-sm text-faint">
                  IPO data is temporarily unavailable.
                </p>
              ) : (isFiltering || isPending) && displayItems.length === 0 ? (
                <p className="px-3.5 py-5 text-center text-sm text-faint">
                  {isPending ? "Opening IPO…" : "Searching…"}
                </p>
              ) : trimmed.length > 0 && results.length === 0 ? (
                <div className="px-3.5 py-5 text-center">
                  <p className="text-sm font-medium text-fg">
                    No IPOs found for &ldquo;{trimmed}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-faint">
                    Try another company or IPO name.
                  </p>
                </div>
              ) : (
                <>
                  {trimmed.length === 0 && (
                    <div className="flex items-center justify-between px-3 pb-1.5 pt-1 text-xs text-faint">
                      <span>{quickItems.length > 0 ? "Open & upcoming" : "Search IPOs by company name"}</span>
                      <kbd className="hidden rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted sm:inline-block">
                        /
                      </kbd>
                    </div>
                  )}

                  {displayItems.length > 0 && (
                    <div ref={trackRef} className="relative">
                      <LiquidIndicator
                        containerRef={trackRef}
                        selector="[data-active]"
                        watch={`${trimmed}:${activeIndex}:${displayItems.length}`}
                        visible={activeIndex >= 0 && activeIndex < displayItems.length}
                        axis="y"
                        className="liquid-hover rounded-xl"
                      />
                      <ul
                        ref={listRef}
                        id={listboxId}
                        role="listbox"
                        aria-label={trimmed.length > 0 ? "Matching IPOs" : "Open and upcoming IPOs"}
                      >
                        {displayItems.map((item, i) => {
                          const active = i === activeIndex;
                          const badge = STATUS_BADGE[item.status];
                          const gmpTone = toneOf(item.gmp);
                          return (
                            <li
                              key={item.slug}
                              id={`${listboxId}-${i}`}
                              role="option"
                              aria-selected={active}
                              data-active={active ? "" : undefined}
                              onPointerEnter={() => setActiveIndex(i)}
                              onPointerMove={() => {
                                if (activeIndex !== i) setActiveIndex(i);
                              }}
                              onClick={() => selectItem(item)}
                              className="relative z-10 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-fg transition-colors duration-150"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-sm font-medium">{item.name}</div>
                                <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                                  <span className={`rounded-full px-2 py-0.5 font-semibold ${badge.cls}`}>
                                    {badge.label}
                                  </span>
                                  {item.board && (
                                    <span className="text-faint">
                                      {item.board === "SME" ? "SME" : "Mainboard"}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {item.gmp !== null && (
                                <div className="shrink-0 text-right">
                                  <div className={`num text-sm font-semibold ${TONE_TEXT[gmpTone]}`}>
                                    {gmpText(item.gmp)}
                                  </div>
                                  {item.gmpPct !== null && (
                                    <div className="num text-[11px] text-faint">
                                      {pct(item.gmpPct)}
                                    </div>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
