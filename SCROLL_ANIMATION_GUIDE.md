# Scroll & Animation Optimization Guide

This document captures the animation architecture, scroll-performance optimizations, and a reusable prompt for implementing the same smooth UX in future projects.

---

## 1. Context & Implemented Features

### A. Smooth Bidirectional Card Scroll Reveal
- **Files**: `app/globals.css` (`@keyframes scroll-card-arc`, `.scroll-card`), `components/motion/CardStagger.tsx` (`MobileScrollSpring`, `DesktopScrollSpring`, `MobileCardScroll`, `CardItem`, `CardPop`), `components/BoardRow.tsx`, `components/subscription/SubscriptionMatrix.tsx`
- **How it works**:
  - **Mobile / Touch (`(max-width: 767px), (hover: none)`)**: Uses native GPU-composited CSS Scroll-Driven Animations (`animation-timeline: view()`, `animation-range: entry 0% exit 100%`) when supported, eliminating per-card JS scroll listeners.
  - **Desktop / Fallback**: Uses Framer Motion `useScroll({ target, offset: ["start end", "end start"] })` smoothed with `useSpring({ stiffness: 120, damping: 22, mass: 0.8, restDelta: 0.0005 })` and eased 8-point `useTransform` curves (zero React re-renders).
  - **Visual curve**: Entering/exiting cards remain semi-transparent (`opacity: 0.35 → 1 → 0.35`, never `0`) with subtle 3D + Z-axis tilt (`translate3d(0, 36px, 0) scale(0.9) rotateX(12deg) rotate(-2deg)` at bottom, mirroring to `-32px / -12deg / +2deg` at top) so no blank card gaps appear.

### B. Scroll & Mobile GPU Hygiene
- **Removed per-frame `:root` CSS variable mutations**: Deleted the `--scroll-p` scroll listener in `components/motion/CandlestickBackdrop.tsx` and replaced dynamic `calc(...)` glass tokens in `app/globals.css` with static values.
- **Freed permanent GPU layers**: Removed permanent `will-change: transform` from `.interactive` and `.odometer-reel` in `app/globals.css`.
- **Disabled costly mobile `backdrop-filter`**: Under `@media (hover: none), (max-width: 768px)`, dropped `backdrop-filter` on cards, `.nav-glass`, and `.search-glass` (using `var(--surface-strong)`).
- **Canvas optimization (`components/motion/CandlestickBackdrop.tsx`)**: Capped DPR (`1` mobile, `1.25` desktop), throttled to ~30fps (`FRAME_MS = 33`), replaced `ctx.shadowBlur` with a soft translucent rect fill, and paused redraws while actively touch-scrolling (resuming `140ms` after scroll stops).
- **Cached scroll dimensions & off-screen virtualization**: Cached `maxScroll` in `ResizeObserver` and `rAF`-throttled scroll checks in `components/ScrollHints.tsx`, and added `content-visibility: auto` on `components/BoardRow.tsx`.

### C. Ink-Splatter Dark-Mode Wipe, Number Odometer & Fresh Pill Glow
- **Ink-splatter theme wipe (`components/nav/themeReveal.ts`, `app/globals.css`)**: Single-layer `::view-transition-new(root)` `clip-path: path("...")` animation expanding outward from the toggle button in both directions, paired with a smooth `1200ms` `easeInOutSine` candlestick palette cross-fade in `components/motion/CandlestickBackdrop.tsx`.
- **Number Odometer (`components/Odometer.tsx`, `components/CountUp.tsx`)**: Vertical per-digit rolling reels (`0–9`) with stagger; automatically collapses each 20-`<span>` reel into a single plain text node once settled to keep the DOM lean.
- **Freshness pill glow (`app/globals.css` `.fresh-pill`, `app/page.tsx`, `app/ipo-gmp-today/page.tsx`)**: Subtle breathing green border glow (`fresh-glow`, `3.6s` ease-in-out).

---

## 2. Reusable Prompt for Future Projects

Copy and paste this prompt into any frontend project to reproduce the same smooth scrolling and card reveal:

```text
Optimize scrolling performance and implement a smooth, bidirectional, spring-loaded card scroll reveal across both desktop and mobile:

1. Card Scroll Animation (Zero-Jank Architecture):
   - On mobile/touch devices (`(max-width: 767px), (hover: none)`) where `CSS.supports("animation-timeline", "view()")` is true, use pure GPU-composited CSS Scroll-Driven Animations (`animation-timeline: view(); animation-range: entry 0% exit 100%`) — zero JS scroll listeners per card.
   - On desktop (and as a fallback for browsers without `animation-timeline: view()`), use Framer Motion `useScroll({ target, offset: ["start end", "end start"] })` smoothed with `useSpring({ stiffness: 120, damping: 22, mass: 0.8, restDelta: 0.0005 })` and eased multi-stop `useTransform` curves (zero React re-renders on scroll).
   - Always observe an untransformed static outer wrapper `div` (never the animated element itself) to prevent scroll oscillation.
   - Use a symmetric curve so cards animate smoothly when scrolling both down and up:
     - Entering/exiting edges stay semi-transparent (`opacity: 0.35`, never `0`, so there are no blank card gaps) with a subtle 3D + Z-axis tilt (`translate3d(0, 36px, 0) scale(0.9) rotateX(12deg) rotate(-2deg)` at bottom, mirroring to `-32px / -12deg / +2deg` at top, with `perspective: 800` and `transform-origin: center center`).
     - Reading zone (`24%`–`76%` of viewport traversal) stays completely flat and crisp (`opacity: 1, y: 0, scale: 1, rotateX: 0, rotate: 0`).
   - Respect `prefers-reduced-motion: reduce` by disabling all scroll transforms/animations.

2. Scroll & Mobile GPU Hygiene:
   - Never mutate CSS custom properties on `:root` (`document.documentElement`) inside scroll listeners, and never read `scrollHeight`/`clientHeight` on raw scroll events (cache dimensions in `ResizeObserver` and `rAF`-throttle scroll handlers).
   - Never leave permanent `will-change: transform` on repeated cards or animated sub-elements; let CSS transitions promote and release layers automatically.
   - On mobile/touch (`@media (hover: none), (max-width: 768px)`), disable `backdrop-filter` on scrolling cards and fixed headers (use a crisp translucent solid background instead).
   - If there is an animated background `<canvas>`, cap DPR (`1` on mobile, `<= 1.25` on desktop), throttle to ~30fps, avoid `ctx.shadowBlur`, and pause redraws while actively touch-scrolling (resuming ~140ms after scroll stops).
   - Use `content-visibility: auto` with `contain-intrinsic-size` on long lists of off-screen rows/cards, and collapse multi-node number/ticker animations back to plain text nodes once settled.
```
