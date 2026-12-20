"use client";
import { useInView, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Number odometer: each digit (`0`–`9`) rolls vertically into place with a per-digit stagger
 * the first time it enters the viewport (and smoothly rolls again if `value` changes).
 * Once settled, collapses the 20-span reel back to a single text node to keep the DOM lean.
 */
export function Odometer({ value, className = "" }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -6% 0px" });
  const reduce = useReducedMotion();
  const [rolled, setRolled] = useState(false);
  const [settled, setSettled] = useState(false);
  const prevValueRef = useRef(value);

  useEffect(() => {
    if (prevValueRef.current !== value) {
      prevValueRef.current = value;
      if (settled) {
        const id = requestAnimationFrame(() => setSettled(false));
        return () => cancelAnimationFrame(id);
      }
    }
  }, [value, settled]);

  useEffect(() => {
    if (!inView || reduce || rolled) return;
    let id2 = 0;
    const id1 = requestAnimationFrame(() => {
      id2 = requestAnimationFrame(() => setRolled(true));
    });
    return () => { cancelAnimationFrame(id1); cancelAnimationFrame(id2); };
  }, [inView, reduce, rolled]);

  useEffect(() => {
    if (!rolled || settled || reduce) return;
    let digitCount = 0;
    for (let i = 0; i < value.length; i++) {
      if (value[i] >= "0" && value[i] <= "9") digitCount++;
    }
    const totalMs = 1150 + digitCount * 155 + 100;
    const timer = window.setTimeout(() => setSettled(true), totalMs);
    return () => window.clearTimeout(timer);
  }, [rolled, settled, reduce, value]);

  if (reduce || settled) {
    return (
      <span ref={ref} className={`num inline-flex items-center tabular-nums leading-[1.25em] ${className}`}>
        {value}
      </span>
    );
  }

  let digitIdx = 0;
  return (
    <span ref={ref} className={`num inline-flex items-center tabular-nums ${className}`}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex items-center">
        {Array.from(value).map((ch, i) => {
          if (ch >= "0" && ch <= "9") {
            const d = Number(ch);
            const delayMs = digitIdx * 45;
            const durationMs = 1150 + digitIdx * 110;
            digitIdx++;
            const row = rolled ? 10 + d : 0;
            return (
              <span key={i} className="odometer-slot">
                <span
                  className="odometer-reel"
                  style={{
                    transform: `translate3d(0, -${row * 1.25}em, 0)`,
                    transitionDuration: `${durationMs}ms`,
                    transitionDelay: `${delayMs}ms`,
                  }}
                >
                  {DIGITS.map((n, j) => (
                    <span key={j} className="odometer-digit">{n}</span>
                  ))}
                </span>
              </span>
            );
          }
          return <span key={i} className="odometer-char">{ch}</span>;
        })}
      </span>
    </span>
  );
}
