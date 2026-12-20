export type Theme = "light" | "dark";

const DURATION_MS = 1400;

// One transition at a time: overlapping view transitions each hold a full-page snapshot.
let active: ViewTransition | null = null;
let activeAnims: Animation[] = [];

function apply(next: Theme) {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch { /* private mode */ }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function easeInOutSine(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

/**
 * Emits a 4-segment clockwise cubic Bézier circle subpath (`M ... c ... c ... c ... c ... z`)
 * so every keyframe has identical commands for smooth native WAAPI interpolation.
 */
function circleSubpath(cx: number, cy: number, radius: number): string {
  const r = round1(Math.max(0.2, radius));
  const k = round1(0.5522847498 * r);
  const x0 = round1(cx);
  const y0 = round1(cy - r);
  return `M${x0} ${y0}c${k} 0 ${r} ${round1(r - k)} ${r} ${r}c0 ${k} ${round1(k - r)} ${r} ${-r} ${r}c${-k} 0 ${-r} ${round1(k - r)} ${-r} ${-r}c0 ${-k} ${round1(r - k)} ${-r} ${r} ${-r}z`;
}

interface Harmonic {
  freq: number;
  phase: number;
  amp: number;
}

interface Droplet {
  x: number;
  y: number;
  angle: number;
  dist: number;
  targetR: number;
}

interface InkSpec {
  endR: number;
  harmonics: Harmonic[];
  droplets: Droplet[];
}

function evalWobble(harmonics: Harmonic[], theta: number): number {
  let sum = 0;
  for (const h of harmonics) sum += h.amp * Math.sin(h.freq * theta + h.phase);
  return sum;
}

function createInkSpec(origin: { x: number; y: number }, width: number, height: number): InkSpec {
  const maxR = Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y));
  const endR = maxR * 1.45;

  const freqs = [3, 5, 7];
  const rawAmps = freqs.map((_, i) => (0.14 / (i * 0.45 + 1)) * (0.75 + Math.random() * 0.5));
  const totalAmp = rawAmps.reduce((a, b) => a + b, 0);
  const scale = totalAmp > 0.34 ? 0.34 / totalAmp : 1;
  const harmonics: Harmonic[] = freqs.map((freq, i) => ({
    freq,
    phase: Math.random() * Math.PI * 2,
    amp: rawAmps[i] * scale,
  }));

  const droplets: Droplet[] = [];
  for (let i = 0; i < 40 && droplets.length < 10; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const dist = Math.hypot(x - origin.x, y - origin.y);
    if (dist < 60) continue;
    const targetR = 8 + Math.random() * 18;
    const overlaps = droplets.some((d) => Math.hypot(d.x - x, d.y - y) < d.targetR + targetR + 8);
    if (overlaps) continue;
    droplets.push({ x, y, angle: Math.atan2(y - origin.y, x - origin.x), dist, targetR });
  }

  return { endR, harmonics, droplets };
}

/**
 * Evaluates a 64-point clockwise polar Fourier contour and connects it with
 * smooth closed Catmull-Rom -> cubic Bézier (`M ... C ... Z`) segments.
 */
function contourSubpath(ox: number, oy: number, frontR: number, harmonics: Harmonic[], t: number): string {
  const N = 20;
  const wobbleScale = 1 - t * 0.45;
  const pts: [number, number][] = [];

  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2;
    const r = Math.max(0.5, frontR * (1 + evalWobble(harmonics, theta) * wobbleScale));
    pts.push([ox + Math.cos(theta) * r, oy + Math.sin(theta) * r]);
  }

  let d = `M${round1(pts[0][0])} ${round1(pts[0][1])}`;
  for (let i = 0; i < N; i++) {
    const p0 = pts[(i - 1 + N) % N];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % N];
    const p3 = pts[(i + 2) % N];
    const c1x = round1(p1[0] + (p2[0] - p0[0]) / 6);
    const c1y = round1(p1[1] + (p2[1] - p0[1]) / 6);
    const c2x = round1(p2[0] - (p3[0] - p1[0]) / 6);
    const c2y = round1(p2[1] - (p3[1] - p1[1]) / 6);
    const ex = round1(p2[0]);
    const ey = round1(p2[1]);
    d += `C${c1x} ${c1y} ${c2x} ${c2y} ${ex} ${ey}`;
  }
  return d + "Z";
}

/**
 * Builds `newKeyframes` (clockwise ink contour + disjoint droplets) and `oldKeyframes`
 * (counter-clockwise outer rect + same ink contour, exact complement under `nonzero` fill-rule).
 */
function buildInkPairKeyframes(
  spec: InkSpec,
  origin: { x: number; y: number },
  offsetX: number,
  offsetY: number,
  includeOld: boolean,
  steps = 24,
): { newKeyframes: string[]; oldKeyframes: string[] } {
  const ox = origin.x - offsetX;
  const oy = origin.y - offsetY;
  const x0 = Math.round(-offsetX - 80);
  const y0 = Math.round(-offsetY - 80);
  const x1 = Math.round(-offsetX + innerWidth + 80);
  const y1 = Math.round(-offsetY + innerHeight + 80);
  const outerRectCCW = `M${x0} ${y0}L${x0} ${y1}L${x1} ${y1}L${x1} ${y0}Z`;

  const newKeyframes: string[] = [];
  const oldKeyframes: string[] = [];

  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const frontR = easeInOutSine(t) * spec.endR;
    const wobbleScale = 1 - t * 0.45;
    let inkPath = contourSubpath(ox, oy, frontR, spec.harmonics, t);

    for (const drop of spec.droplets) {
      const triggerR = drop.dist * 0.52;
      const growSpan = Math.max(48, drop.dist * 0.22);
      const p = Math.min(1, Math.max(0, (frontR - triggerR) / growSpan));
      const rawR = drop.targetR * easeInOutSine(p);
      const contourR = Math.max(0.5, frontR * (1 + evalWobble(spec.harmonics, drop.angle) * wobbleScale));
      const r = Math.min(rawR, Math.max(0.2, drop.dist - contourR - 2));
      inkPath += circleSubpath(drop.x - offsetX, drop.y - offsetY, r);
    }

    newKeyframes.push(`path("${inkPath}")`);
    if (includeOld) oldKeyframes.push(`path("${outerRectCCW}${inkPath}")`);
  }

  return { newKeyframes, oldKeyframes };
}

/**
 * Switches theme with an organic ink-splatter clip-path reveal expanding from `origin` (the toggle's centre).
 * Uses a 4-layer View Transition stack (candle-bg < candle-canvas < page-content < site-header) with
 * exact-complement cutouts on `old(page-content)` and `old(site-header)` so glass cards never double-blend
 * and the live candlestick canvas stays strictly behind foreground content at 60fps.
 */
export async function setThemeWithReveal(next: Theme, origin: { x: number; y: number }) {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("startViewTransition" in document)) return apply(next);

  try {
    for (const a of activeAnims) a.cancel();
    activeAnims = [];
    active?.skipTransition();
  } catch { /* already settled */ }

  root.style.setProperty("--reveal-x", `${origin.x}px`);
  root.style.setProperty("--reveal-y", `${origin.y}px`);
  root.dataset.themeTransition = next;

  const transition = document.startViewTransition(() => apply(next));
  active = transition;
  const ownAnims: Animation[] = [];

  transition.finished.finally(() => {
    // A finished fill:both pseudo-element animation would re-attach to the next transition's pseudo tree.
    for (const a of ownAnims) a.cancel();
    if (active !== transition) return;
    delete root.dataset.themeTransition;
    active = null;
    activeAnims = [];
  });

  try { await transition.ready; } catch { return; } // skipped: theme already applied

  const spec = createInkSpec(origin, innerWidth, innerHeight);
  const timing = { duration: DURATION_MS, easing: "linear", fill: "both" as const };
  const layers: { name: string; selector: string; cutoutOld: boolean }[] = [
    { name: "candle-bg", selector: ".candle-bg-gradient", cutoutOld: false },
    { name: "page-content", selector: ".page-shell", cutoutOld: true },
    { name: "site-header", selector: "header", cutoutOld: true },
  ];

  for (const layer of layers) {
    const el = document.querySelector(layer.selector);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    const { newKeyframes, oldKeyframes } = buildInkPairKeyframes(
      spec,
      origin,
      rect.left,
      rect.top,
      layer.cutoutOld,
    );
    try {
      ownAnims.push(root.animate({ clipPath: newKeyframes }, { ...timing, pseudoElement: `::view-transition-new(${layer.name})` }));
      if (layer.cutoutOld) {
        ownAnims.push(root.animate({ clipPath: oldKeyframes }, { ...timing, pseudoElement: `::view-transition-old(${layer.name})` }));
      }
    } catch { /* layer may not have participated in this transition */ }
  }
  activeAnims = ownAnims;
}
