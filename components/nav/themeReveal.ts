export type Theme = "light" | "dark";

const TRANSITION_MS = 380;
let transitionTimer = 0;

function apply(next: Theme) {
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("theme", next);
  } catch {
    /* private mode */
  }
}

/**
 * Switches theme immediately without capturing a frozen view-transition bitmap,
 * so live canvas animations (CandlestickBackdrop) continue uninterrupted while
 * theme colors and surfaces crossfade smoothly.
 */
export async function setThemeWithReveal(next: Theme, _origin?: { x: number; y: number }) {
  void _origin;
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reduce) {
    window.clearTimeout(transitionTimer);
    delete root.dataset.themeTransition;
    apply(next);
    return;
  }

  window.clearTimeout(transitionTimer);
  root.dataset.themeTransition = "switching";
  apply(next);

  transitionTimer = window.setTimeout(() => {
    delete root.dataset.themeTransition;
    transitionTimer = 0;
  }, TRANSITION_MS);
}
