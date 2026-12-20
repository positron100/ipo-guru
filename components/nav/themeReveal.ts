export type Theme = "light" | "dark";

const DURATION_MS = 2100;

// One transition at a time: overlapping view transitions each hold a full-page snapshot.
let active: ViewTransition | null = null;
let activeAnim: Animation | null = null;

function apply(next: Theme) {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch { /* private mode */ }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function easeInOutSine(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

/**
 * Emits a 4-segment cubic Bézier circle subpath (`M ... c ... c ... c ... c ... z`)
 * so every keyframe has identical commands for smooth native WAAPI interpolation.
 */
function circleSubpath(cx: number, cy: number, radius: number): string {
  const r = round1(Math.max(0.2, radius));
  const k = round1(0.5522847498 * r);
  const x0 = round1(cx);
  const y0 = round1(cy - r);
  return `M${x0} ${y0}c${k} 0 ${r} ${round1(r - k)} ${r} ${r}c0 ${k} ${round1(k - r)} ${r} ${-r} ${r}c${-k} 0 ${-r} ${round1(k - r)} ${-r} ${-r}c0 ${-k} ${round1(r - k)} ${-r} ${r} ${-r}z`;
}

/**
 * Builds `steps + 1` `clip-path: path("...")` keyframes for a bold, organic paint-splatter reveal
 * expanding outward from `origin`: a central core, 24 deep perimeter lobes, 16 shoreline bumps,
 * and 28 satellite droplets that splatter ahead of the advancing front.
 */
function buildInkKeyframes(origin: { x: number; y: number }, width: number, height: number, steps = 72): string[] {
  const maxR = Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y));
  const endR = maxR * 1.18;

  const lobes = Array.from({ length: 24 }, (_, i) => {
    const angle = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
    return {
      angle,
      speed: 0.72 + Math.random() * 0.5,
      distRatio: 0.92 + Math.random() * 0.13,
      radiusRatio: 0.22 + Math.random() * 0.16,
      lag: Math.random() * 0.08,
    };
  });

  const bumps = Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    return {
      angle,
      distRatio: 1.02 + Math.random() * 0.18,
      baseSize: 14 + Math.random() * 24,
    };
  });

  const droplets = Array.from({ length: 28 }, () => {
    let x = Math.random() * width;
    let y = Math.random() * height;
    let dist = Math.hypot(x - origin.x, y - origin.y);
    for (let attempt = 0; attempt < 8 && dist < 50; attempt++) {
      x = Math.random() * width;
      y = Math.random() * height;
      dist = Math.hypot(x - origin.x, y - origin.y);
    }
    return {
      x,
      y,
      dist: Math.max(50, dist),
      targetR: 6 + Math.random() * 28,
    };
  });

  const keyframes: string[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const eased = easeInOutSine(t);
    const frontR = eased * endR;
    const parts: string[] = [circleSubpath(origin.x, origin.y, frontR)];

    for (const lobe of lobes) {
      const lt = Math.max(0, (t - lobe.lag) / (1 - lobe.lag));
      const lr = easeInOutSine(lt) * endR * lobe.speed;
      const cx = origin.x + Math.cos(lobe.angle) * lr * lobe.distRatio;
      const cy = origin.y + Math.sin(lobe.angle) * lr * lobe.distRatio;
      parts.push(circleSubpath(cx, cy, lr * lobe.radiusRatio));
    }

    for (const bump of bumps) {
      const cx = origin.x + Math.cos(bump.angle) * frontR * bump.distRatio;
      const cy = origin.y + Math.sin(bump.angle) * frontR * bump.distRatio;
      const r = bump.baseSize * Math.min(1, eased * 2.2) * (1 - Math.max(0, t - 0.85) * 2);
      parts.push(circleSubpath(cx, cy, r));
    }

    for (const drop of droplets) {
      const triggerR = drop.dist * 0.5;
      const growSpan = Math.max(50, drop.dist * 0.22);
      const p = Math.min(1, Math.max(0, (frontR - triggerR) / growSpan));
      parts.push(circleSubpath(drop.x, drop.y, drop.targetR * easeInOutSine(p)));
    }

    keyframes.push(`path("${parts.join("")}")`);
  }

  return keyframes;
}

/**
 * Switches theme with an organic ink-splatter clip-path reveal expanding from `origin` (the toggle's centre).
 * Both light→dark and dark→light expand outward on `::view-transition-new(root)`.
 * The pseudo-element CSS lives in globals.css.
 */
export async function setThemeWithReveal(next: Theme, origin: { x: number; y: number }) {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("startViewTransition" in document)) return apply(next);

  try { activeAnim?.cancel(); active?.skipTransition(); } catch { /* already settled */ }

  root.style.setProperty("--reveal-x", `${origin.x}px`);
  root.style.setProperty("--reveal-y", `${origin.y}px`);
  root.dataset.themeTransition = next;

  const transition = document.startViewTransition(() => apply(next));
  active = transition;
  let own: Animation | null = null;

  transition.finished.finally(() => {
    // A finished fill:both pseudo-element animation would re-attach to the next transition's pseudo tree.
    own?.cancel();
    if (active !== transition) return;
    delete root.dataset.themeTransition;
    active = activeAnim = null;
  });

  try { await transition.ready; } catch { return; } // skipped: theme already applied

  own = activeAnim = root.animate(
    { clipPath: buildInkKeyframes(origin, innerWidth, innerHeight) },
    { duration: DURATION_MS, easing: "linear", fill: "both", pseudoElement: "::view-transition-new(root)" },
  );
}
