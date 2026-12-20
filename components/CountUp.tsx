"use client";
import { pct, rupee, signedRupee } from "@/lib/format";
import { Odometer } from "@/components/Odometer";

/** Same strings the static UI prints, so the final frame is exactly the server-rendered text. */
const FORMATS = {
  gmp: (v: number) => (v === 0 ? "₹0" : signedRupee(v)!),
  pct: (v: number) => pct(v)!,
  rupee: (v: number) => rupee(v)!,
  x: (v: number) => `${v.toFixed(2)}x`,
} as const;
export type CountFormat = keyof typeof FORMATS;

/**
 * Headline-metric odometer: delegates to <Odometer> with the formatted server-rendered string.
 */
export function CountUp({ value, format }: { value: number; format: CountFormat }) {
  return <Odometer value={FORMATS[format](value)} />;
}
