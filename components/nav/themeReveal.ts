export type Theme = "light" | "dark";

const DURATION_MS = 1400;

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

interface InkSpec {
  endR: number;
  lobes: { angle: number; speed: number; distRatio: number; radiusRatio: number; lag: number }[];
  bumps: { angle: number; distRatio: number; baseSize: number }[];
  droplets: { x: number; y: number; dist: number; targetR: number }[];
}

function createInkSpec(origin: { x: number; y: number }, width: number, height: number): InkSpec {
  const maxR = Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y));
  const endR = maxR * 1.18;

  const lobes = Array.from({ length: 24 }, (_, i) => ({
    angle: (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.24,
    speed: 0.72 + Math.random() * 0.5,
    distRatio: 0.92 + Math.random() * 0.13,
    radiusRatio: 0.22 + Math.random() * 0.16,
    lag: Math.random() * 0.08,
  }));

  const bumps = Array.from({ length: 16 }, (_, i) => ({
    angle: (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.35,
    distRatio: 1.02 + Math.random() * 0.18,
    baseSize: 14 + Math.random() * 24,
  }));

  const droplets = Array.from({ length: 28 }, () => {
    let x = Math.random() * width;
    let y = Math.random() * height;
    let dist = Math.hypot(x - origin.x, y - origin.y);
    for (let attempt = 0; attempt < 8 && dist < 50; attempt++) {
      x = Math.random() * width;
      y = Math.random() * height;
      dist = Math.hypot(x - origin.x, y - origin.y);
    }
    return { x, y, dist: Math.max(50, dist), targetR: 6 + Math.random() * 28 };
  });

  return { endR, lobes, bumps, droplets };
}

/**
 * Builds `steps + 1` `clip-path: path("...")` keyframes from a shared `InkSpec`,
 * shifted by `(-offsetX, -offsetY)` so every view-transition layer shares the exact same
 * screen-space paint-splatter edge.
 */
function buildInkKeyframes(
  spec: InkSpec,
  origin: { x: number; y: number },
  offsetX: number,
  offsetY: number,
  steps = 72,
): string[] {
  const ox = origin.x - offsetX;
  const oy = origin.y - offsetY;
  const keyframes: string[] = [];

  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const eased = easeInOutSine(t);
    const frontR = eased * spec.endR;
    const parts: string[] = [circleSubpath(ox, oy, frontR)];

    for (const lobe of spec.lobes) {
      const lt = Math.max(0, (t - lobe.lag) / (1 - lobe.lag));
      const lr = easeInOutSine(lt) * spec.endR * lobe.speed;
      const cx = ox + Math.cos(lobe.angle) * lr * lobe.distRatio;
      const cy = oy + Math.sin(lobe.angle) * lr * lobe.distRatio;
      parts.push(circleSubpath(cx, cy, lr * lobe.radiusRatio));
    }

    for (const bump of spec.bumps) {
      const cx = ox + Math.cos(bump.angle) * frontR * bump.distRatio;
      const cy = oy + Math.sin(bump.angle) * frontR * bump.distRatio;
      const r = bump.baseSize * Math.min(1, eased * 2.2) * (1 - Math.max(0, t - 0.85) * 2);
      parts.push(circleSubpath(cx, cy, r));
    }

    for (const drop of spec.droplets) {
      const triggerR = drop.dist * 0.5;
      const growSpan = Math.max(50, drop.dist * 0.22);
      const p = Math.min(1, Math.max(0, (frontR - triggerR) / growSpan));
      parts.push(circleSubpath(drop.x - offsetX, drop.y - offsetY, drop.targetR * easeInOutSine(p)));
    }

    keyframes.push(`path("${parts.join("")}")`);
  }

  return keyframes;
}

/**
 * Switches theme with an organic ink-splatter clip-path reveal expanding from `origin` (the toggle's centre).
 * Uses a 4-layer View Transition stack (candle-bg < candle-canvas < page-content < site-header) so the
 * live candlestick canvas stays behind cards/navbar and never freezes or overlays foreground content.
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

  const spec = createInkSpec(origin, innerWidth, innerHeight);
  own = activeAnim = root.animate(
    { clipPath: buildInkKeyframes(spec, origin, 0, 0) },
    { duration: DURATION_MS, easing: "linear", fill: "both", pseudoElement: "::view-transition-new(root)" },
  );
}
