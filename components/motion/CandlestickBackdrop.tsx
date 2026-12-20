"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

type CandleBehavior = "active" | "growing" | "shrinking" | "calm";

interface Candle {
  open: number;
  close: number;
  targetClose: number;
  high: number;
  targetHigh: number;
  low: number;
  targetLow: number;
  phase: number;
  bodySpeed: number;
  wickSpeed: number;
  widthRatio: number;
  behavior: CandleBehavior;
  nudgeAt: number;
  wickNudgeAt: number;
}

interface Palette {
  bullTop: string;
  bullBottom: string;
  bullGlow: string;
  bullWick: string;
  bearTop: string;
  bearBottom: string;
  bearWick: string;
  grid: string;
  maStroke: string;
  maFillTop: string;
  maFillBottom: string;
}

type Rgba = readonly [number, number, number, number];

const DARK_RGBA: Record<keyof Palette, Rgba> = {
  bullTop: [216, 180, 254, 0.56],
  bullBottom: [139, 92, 246, 0.34],
  bullGlow: [192, 132, 252, 0.45],
  bullWick: [221, 214, 254, 0.48],
  bearTop: [168, 85, 247, 0.36],
  bearBottom: [134, 25, 143, 0.28],
  bearWick: [240, 171, 252, 0.34],
  grid: [196, 181, 253, 0.08],
  maStroke: [216, 180, 254, 0.38],
  maFillTop: [167, 139, 250, 0.14],
  maFillBottom: [139, 92, 246, 0.0],
};

const LIGHT_RGBA: Record<keyof Palette, Rgba> = {
  bullTop: [124, 58, 237, 0.24],
  bullBottom: [167, 139, 250, 0.16],
  bullGlow: [139, 92, 246, 0.22],
  bullWick: [109, 40, 217, 0.26],
  bearTop: [147, 51, 234, 0.2],
  bearBottom: [192, 38, 211, 0.14],
  bearWick: [162, 28, 175, 0.22],
  grid: [124, 58, 237, 0.06],
  maStroke: [124, 58, 237, 0.24],
  maFillTop: [139, 92, 246, 0.09],
  maFillBottom: [167, 139, 250, 0.0],
};

function lerpRgba(a: Rgba, b: Rgba, t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  const al = (a[3] + (b[3] - a[3]) * t).toFixed(3);
  return `rgba(${r}, ${g}, ${bl}, ${al})`;
}

function lerpPalette(t: number): Palette {
  return {
    bullTop: lerpRgba(LIGHT_RGBA.bullTop, DARK_RGBA.bullTop, t),
    bullBottom: lerpRgba(LIGHT_RGBA.bullBottom, DARK_RGBA.bullBottom, t),
    bullGlow: lerpRgba(LIGHT_RGBA.bullGlow, DARK_RGBA.bullGlow, t),
    bullWick: lerpRgba(LIGHT_RGBA.bullWick, DARK_RGBA.bullWick, t),
    bearTop: lerpRgba(LIGHT_RGBA.bearTop, DARK_RGBA.bearTop, t),
    bearBottom: lerpRgba(LIGHT_RGBA.bearBottom, DARK_RGBA.bearBottom, t),
    bearWick: lerpRgba(LIGHT_RGBA.bearWick, DARK_RGBA.bearWick, t),
    grid: lerpRgba(LIGHT_RGBA.grid, DARK_RGBA.grid, t),
    maStroke: lerpRgba(LIGHT_RGBA.maStroke, DARK_RGBA.maStroke, t),
    maFillTop: lerpRgba(LIGHT_RGBA.maFillTop, DARK_RGBA.maFillTop, t),
    maFillBottom: lerpRgba(LIGHT_RGBA.maFillBottom, DARK_RGBA.maFillBottom, t),
  };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function isDarkTheme(): boolean {
  const theme = document.documentElement.dataset.theme;
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function pickBehavior(): CandleBehavior {
  const r = Math.random();
  if (r < 0.38) return "active";
  if (r < 0.6) return "growing";
  if (r < 0.8) return "shrinking";
  return "calm";
}

function createCandle(prevClose: number, trendTime: number, index: number): Candle {
  const wave =
    Math.sin(trendTime * 0.42 + index * 0.31) * 0.032 +
    Math.cos(trendTime * 0.19 + index * 0.13) * 0.022;
  const meanPull = (0.5 - prevClose) * 0.18;
  const delta = (Math.random() - 0.48) * 0.11 + wave + meanPull;
  const open = clamp(prevClose, 0.2, 0.8);
  const targetClose = clamp(open + delta, 0.16, 0.84);
  const top = Math.max(open, targetClose);
  const bottom = Math.min(open, targetClose);
  const targetHigh = clamp(top + 0.018 + Math.random() * 0.055, top, 0.92);
  const targetLow = clamp(bottom - 0.018 - Math.random() * 0.055, 0.08, bottom);

  return {
    open,
    close: open + (targetClose - open) * 0.45,
    targetClose,
    high: top + (targetHigh - top) * 0.4,
    targetHigh,
    low: bottom - (bottom - targetLow) * 0.4,
    targetLow,
    phase: Math.random() * Math.PI * 2,
    bodySpeed: 0.7 + Math.random() * 1.5,
    wickSpeed: 0.9 + Math.random() * 1.7,
    widthRatio: 0.52 + Math.random() * 0.14,
    behavior: pickBehavior(),
    nudgeAt: 0.7 + Math.random() * 1.8,
    wickNudgeAt: 0.6 + Math.random() * 1.6,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Decorative lavender-gradient animated candlestick backdrop.
 * Runs entirely on HTML5 Canvas via requestAnimationFrame (zero React re-renders),
 * pauses when offscreen or hidden, and renders a static frame under prefers-reduced-motion.
 */
export function CandlestickBackdrop() {
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    let lastP = -1;

    const syncScroll = () => {
      raf = 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const span = Math.max(400, Math.min(maxScroll, 1800));
      const p = clamp(window.scrollY / span, 0, 1);
      if (Math.abs(p - lastP) > 0.002) {
        lastP = p;
        document.documentElement.style.setProperty("--scroll-p", p.toFixed(4));
      }
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(syncScroll);
    };

    syncScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

    let width = 0;
    let height = 0;
    let dpr = 1;
    let slotWidth = 24;
    let offsetX = 0;
    let trendClock = 0;
    let candleCounter = 0;
    const candles: Candle[] = [];
    let paletteT = isDarkTheme() ? 1 : 0;
    let paletteFrom = paletteT;
    let paletteTarget = paletteT;
    let paletteStart = 0;
    const PALETTE_FADE_MS = 1200;
    let palette = lerpPalette(paletteT);
    let rafId = 0;
    let lastTime = 0;
    let ready = false;

    const populate = () => {
      slotWidth = width < 640 ? 18 : 24;
      const needed = Math.ceil(width / slotWidth) + 5;
      if (candles.length === 0) {
        let prev = 0.52;
        for (let i = 0; i < needed; i++) {
          const c = createCandle(prev, trendClock, candleCounter++);
          c.close = c.targetClose;
          c.high = c.targetHigh;
          c.low = c.targetLow;
          candles.push(c);
          prev = c.close;
        }
      } else {
        while (candles.length < needed) {
          const prev = candles[candles.length - 1]?.targetClose ?? 0.5;
          const c = createCandle(prev, trendClock, candleCounter++);
          c.close = c.targetClose;
          c.high = c.targetHigh;
          c.low = c.targetLow;
          candles.push(c);
        }
      }
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.floor(rect.width));
      const nextHeight = Math.max(1, Math.floor(rect.height));

      if (
        width > 0 &&
        height > 0 &&
        Math.abs(nextWidth - width) < 2 &&
        Math.abs(nextHeight - height) < 160
      ) {
        return;
      }

      width = nextWidth;
      height = nextHeight;
      dpr = Math.min(window.devicePixelRatio || 1, nextWidth < 640 ? 1.5 : 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      populate();
      draw();
    };

    const stepSimulation = (dt: number) => {
      trendClock += dt;
      const driftSpeed = width < 640 ? 11 : 14;
      offsetX += driftSpeed * dt;

      while (offsetX >= slotWidth) {
        offsetX -= slotWidth;
        candles.shift();
        const prev = candles[candles.length - 1]?.targetClose ?? 0.5;
        candles.push(createCandle(prev, trendClock, candleCounter++));
      }

      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];

        c.nudgeAt -= dt;
        if (c.nudgeAt <= 0) {
          c.nudgeAt = 0.8 + Math.random() * 1.8;
          if (c.behavior === "active") {
            const delta = (Math.random() - 0.49) * 0.11;
            c.targetClose = clamp(c.targetClose + delta, 0.14, 0.86);
          } else if (c.behavior === "growing") {
            const dir = c.targetClose >= c.open ? 1 : -1;
            const bodySize = Math.abs(c.targetClose - c.open);
            if (bodySize > 0.18) {
              c.behavior = "shrinking";
            } else {
              c.targetClose = clamp(c.targetClose + dir * (0.02 + Math.random() * 0.045), 0.14, 0.86);
            }
          } else if (c.behavior === "shrinking") {
            const diff = c.open - c.targetClose;
            if (Math.abs(diff) < 0.018) {
              c.behavior = "growing";
            } else {
              c.targetClose = clamp(c.targetClose + diff * (0.28 + Math.random() * 0.35), 0.14, 0.86);
            }
          } else {
            c.targetClose = clamp(c.targetClose + (Math.random() - 0.5) * 0.015, 0.14, 0.86);
          }
        }

        c.wickNudgeAt -= dt;
        if (c.wickNudgeAt <= 0) {
          c.wickNudgeAt = 0.7 + Math.random() * 1.6;
          const top = Math.max(c.open, c.targetClose);
          const bottom = Math.min(c.open, c.targetClose);
          c.targetHigh = clamp(top + 0.012 + Math.random() * 0.063, top, 0.93);
          c.targetLow = clamp(bottom - 0.012 - Math.random() * 0.063, 0.07, bottom);
        }

        const kb = 1 - Math.exp(-c.bodySpeed * dt);
        const kw = 1 - Math.exp(-c.wickSpeed * dt);
        c.close += (c.targetClose - c.close) * kb;
        c.high = Math.max(c.high + (c.targetHigh - c.high) * kw, Math.max(c.open, c.close));
        c.low = Math.min(c.low + (c.targetLow - c.low) * kw, Math.min(c.open, c.close));
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const padTop = height * 0.08;
      const chartH = height * 0.84;
      const toY = (v: number) => padTop + (1 - v) * chartH;

      // Subtle horizontal guide lines
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1;
      for (let g = 1; g <= 4; g++) {
        const gy = Math.round(padTop + (chartH * g) / 5) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      // Moving-average lavender ribbon behind candles
      if (candles.length > 2) {
        const points: { x: number; y: number }[] = [];
        for (let i = 0; i < candles.length; i++) {
          const c = candles[i];
          const x = i * slotWidth - offsetX + slotWidth * 0.5;
          const mid = (c.open + c.close) * 0.5;
          points.push({ x, y: toY(mid) });
        }

        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length - 1; i++) {
          const xc = (points[i].x + points[i + 1].x) * 0.5;
          const yc = (points[i].y + points[i + 1].y) * 0.5;
          ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
        }
        const lastPt = points[points.length - 1];
        ctx.lineTo(lastPt.x, lastPt.y);

        ctx.strokeStyle = palette.maStroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.lineTo(lastPt.x, padTop + chartH);
        ctx.lineTo(points[0].x, padTop + chartH);
        ctx.closePath();
        const areaGrad = ctx.createLinearGradient(0, padTop, 0, padTop + chartH);
        areaGrad.addColorStop(0, palette.maFillTop);
        areaGrad.addColorStop(1, palette.maFillBottom);
        ctx.fillStyle = areaGrad;
        ctx.fill();
      }

      // Candlesticks
      const activeStart = Math.max(0, candles.length - 4);
      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const cx = i * slotWidth - offsetX + slotWidth * 0.5;
        if (cx < -slotWidth || cx > width + slotWidth) continue;

        const bullish = c.close >= c.open;
        const yOpen = toY(c.open);
        const yClose = toY(c.close);
        const yHigh = toY(c.high);
        const yLow = toY(c.low);

        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(4, Math.abs(yClose - yOpen));
        const bodyW = Math.max(5, slotWidth * c.widthRatio);
        const bodyX = cx - bodyW * 0.5;

        // Wick
        ctx.strokeStyle = bullish ? palette.bullWick : palette.bearWick;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx, yHigh);
        ctx.lineTo(cx, yLow);
        ctx.stroke();

        // Body
        const grad = ctx.createLinearGradient(0, bodyTop, 0, bodyTop + bodyH);
        if (bullish) {
          grad.addColorStop(0, palette.bullTop);
          grad.addColorStop(1, palette.bullBottom);
        } else {
          grad.addColorStop(0, palette.bearTop);
          grad.addColorStop(1, palette.bearBottom);
        }

        const isExpandingBull =
          bullish &&
          !document.documentElement.dataset.themeTransition &&
          (i >= activeStart || c.targetClose > c.close + 0.008);
        if (isExpandingBull) {
          ctx.save();
          ctx.shadowColor = palette.bullGlow;
          ctx.shadowBlur = 10;
          ctx.fillStyle = grad;
          drawRoundedRect(ctx, bodyX, bodyTop, bodyW, bodyH, 3);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = grad;
          drawRoundedRect(ctx, bodyX, bodyTop, bodyW, bodyH, 3);
          ctx.fill();
        }
      }

      if (!ready) {
        ready = true;
        canvas.dataset.ready = "true";
      }
    };

    const tick = (now: number) => {
      if (document.hidden || reduceQuery.matches) {
        rafId = 0;
        return;
      }
      if (paletteT !== paletteTarget) {
        const p = clamp((now - paletteStart) / PALETTE_FADE_MS, 0, 1);
        const eased = 0.5 - 0.5 * Math.cos(Math.PI * p);
        paletteT = p >= 1 ? paletteTarget : paletteFrom + (paletteTarget - paletteFrom) * eased;
        palette = lerpPalette(paletteT);
      }
      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
      lastTime = now;
      stepSimulation(dt);
      draw();
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (reduceQuery.matches) {
        draw();
        return;
      }
      if (!rafId && !document.hidden) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    resize();
    startLoop();

    const ro = new ResizeObserver(() => {
      resize();
      if (reduceQuery.matches) draw();
    });
    ro.observe(container);

    const onVisibility = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onThemeChange = () => {
      const nextTarget = isDarkTheme() ? 1 : 0;
      if (reduceQuery.matches) {
        paletteT = paletteFrom = paletteTarget = nextTarget;
        palette = lerpPalette(paletteT);
        draw();
        return;
      }
      if (nextTarget !== paletteTarget) {
        paletteFrom = paletteT;
        paletteTarget = nextTarget;
        paletteStart = performance.now();
      }
    };
    const mo = new MutationObserver(onThemeChange);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    darkQuery.addEventListener("change", onThemeChange);

    const onReduceChange = () => {
      if (reduceQuery.matches) {
        stopLoop();
        draw();
      } else {
        startLoop();
      }
    };
    reduceQuery.addEventListener("change", onReduceChange);

    return () => {
      stopLoop();
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      darkQuery.removeEventListener("change", onThemeChange);
      reduceQuery.removeEventListener("change", onReduceChange);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="candle-backdrop pointer-events-none z-0 select-none overflow-hidden"
    >
      <div className="candle-bg-gradient absolute inset-0" />
      <canvas ref={canvasRef} className="candle-canvas absolute inset-0 h-full w-full" />
      <div className="candle-bg-overlay absolute inset-0" />
    </div>
  );
}
