export type Theme = "light" | "dark";

const DURATION_MS = 800;
const EASING = "cubic-bezier(0.65, 0, 0.35, 1)";

// One transition at a time: overlapping view transitions each hold a full-page snapshot.
let active: ViewTransition | null = null;
let activeAnim: Animation | null = null;
let activeBgAnim: Animation | null = null;

function apply(next: Theme) {
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("theme", next);
  } catch {
    /* private mode */
  }
}

/**
 * Switches theme with a circular clip-path reveal from `origin` (the toggle's centre).
 * Light→dark grows the new (dark) layer; dark→light retraces it by shrinking the old (dark) layer
 * back into the same point. `.candle-backdrop` is isolated into its own live view-transition
 * layer behind `root` so the animated candlestick canvas never freezes during the reveal.
 */
export async function setThemeWithReveal(next: Theme, origin: { x: number; y: number }) {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("startViewTransition" in document)) return apply(next);

  try {
    activeAnim?.cancel();
    activeBgAnim?.cancel();
    active?.skipTransition();
  } catch {
    /* already settled */
  }

  const toDark = next === "dark";
  root.style.setProperty("--reveal-x", `${origin.x}px`);
  root.style.setProperty("--reveal-y", `${origin.y}px`);
  root.dataset.themeTransition = toDark ? "to-dark" : "to-light";

  const radius = Math.hypot(
    Math.max(origin.x, innerWidth - origin.x),
    Math.max(origin.y, innerHeight - origin.y),
  );
  const transition = document.startViewTransition(() => apply(next));
  active = transition;
  let own: Animation | null = null;
  let ownBg: Animation | null = null;

  transition.finished.finally(() => {
    // A finished fill:both pseudo-element animation would re-attach to the next transition's pseudo tree.
    own?.cancel();
    ownBg?.cancel();
    if (active !== transition) return;
    delete root.dataset.themeTransition;
    active = activeAnim = activeBgAnim = null;
  });

  try {
    await transition.ready;
  } catch {
    return;
  }

  const grow = [
    `circle(0px at ${origin.x}px ${origin.y}px)`,
    `circle(${radius}px at ${origin.x}px ${origin.y}px)`,
  ];
  const clipFrames = toDark ? grow : [...grow].reverse();

  own = activeAnim = root.animate(
    { clipPath: clipFrames },
    {
      duration: DURATION_MS,
      easing: EASING,
      fill: "both",
      pseudoElement: toDark ? "::view-transition-new(root)" : "::view-transition-old(root)",
    },
  );

  const darkBg = document.querySelector<HTMLElement>(".candle-bg-dark");
  if (darkBg) {
    ownBg = activeBgAnim = darkBg.animate(
      { clipPath: clipFrames },
      { duration: DURATION_MS, easing: EASING, fill: "both" },
    );
  }
}
