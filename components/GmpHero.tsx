import type { Ipo } from "@/lib/types";
import { deriveIpo, referencePrice } from "@/lib/gmp";
import { pct, rupee, signedRupee } from "@/lib/format";
import { GlassPanel } from "@/components/glass/GlassStatic";
import { CountUp } from "@/components/CountUp";
import { Fresh } from "@/components/Fresh";
import { PctPill, TONE_TEXT, toneOf } from "@/components/Gmp";
import { Icon } from "@/components/Icon";
import { Odometer } from "@/components/Odometer";

const GLOW = {
  gain: "from-gain/14", loss: "from-loss/14", flat: "from-accent/10", none: "from-accent/8",
} as const;

/** Sentiment meter: centre = issue price; bar extends right (premium) or left (discount), capped at ±25%. */
function Meter({ value, reference }: { value: number; reference: string }) {
  const w = Math.min(Math.abs(value), 25) / 25 * 50;
  const t = toneOf(value);
  return (
    <div className="mt-6 sm:mt-8" role="img" aria-label={`Estimated ${pct(value)} versus the ${reference.toLowerCase()}`}>
      <div className="relative h-1.5 rounded-full bg-line">
        <div className="absolute inset-y-[-3px] left-1/2 w-px bg-line-strong" />
        <div
          className={`bar-grow absolute inset-y-0 rounded-full ${t === "loss" ? "bg-loss" : "bg-gain"}`}
          style={{ width: `${w}%`, [value < 0 ? "right" : "left"]: "50%", transformOrigin: value < 0 ? "right" : "left" }}
        />
      </div>
      <div className="t-caption mt-2 flex justify-between normal-case tracking-normal"><span>Discount</span><span>{reference}</span><span>Premium</span></div>
    </div>
  );
}

export function GmpHero({ ipo }: { ipo: Ipo }) {
  const v = ipo.gmp?.value ?? null;
  const d = deriveIpo(ipo);
  const reference = ipo.listing.issuePrice !== null ? "Final issue price" : "Upper band";
  const t = toneOf(v);
  const stale = ipo.status === "closed" || ipo.status === "listed";
  const updated = ipo.gmp?.updatedAt ?? null;
  // Movement is only claimed when the provider supplied history: newest reading first.
  const delta = ipo.history && ipo.history.length >= 2 ? ipo.history[0].gmp - ipo.history[1].gmp : null;
  const move = delta === null ? null : delta > 0 ? "up" : delta < 0 ? "down" : "flat";

  return (
    <GlassPanel className={`enter overflow-hidden bg-gradient-to-br ${GLOW[t]} to-transparent p-5 sm:p-10 lg:p-14`} style={{ "--i": 2 } as React.CSSProperties}>
      <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="t-caption flex items-center gap-2"><Icon name="bolt" size={13} />Grey-market premium · unofficial</div>
        {updated && (
          <Fresh iso={updated} label="GMP updated" className="!text-faint" />
        )}
      </div>

      <div className="mt-6 grid gap-6 sm:mt-8 sm:gap-10 md:grid-cols-[1.2fr_1fr] md:items-end lg:gap-16">
        <div>
          <div className="t-small text-muted">{stale ? "Last reported GMP" : "Current GMP"}</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className={`t-metric text-[clamp(3rem,10vw,7.5rem)] ${v === null ? "!text-2xl !font-normal text-faint" : TONE_TEXT[t]}`}>
              {v === null ? "Not reported" : <CountUp value={v} format="gmp" />}
            </span>
            {v !== null && <PctPill value={d.estGainPct} count still={stale} className="!px-3 !py-1 !text-sm" />}
            {move && delta !== null && (
              <span className={`${move === "up" ? "trend-up text-gain" : move === "down" ? "trend-down text-loss" : "text-muted"} t-small inline-flex items-center gap-1.5 font-medium`}>
                <Icon name={move} size={15} />
                {move === "up" ? "Rising" : move === "down" ? "Falling" : "Unchanged"}
                {delta !== 0 && <span className="num text-faint">{signedRupee(delta)} vs previous reading</span>}
              </span>
            )}
          </div>
          {v !== null && d.estGainPct !== null && <Meter value={d.estGainPct} reference={reference} />}
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:gap-4">
          <Cell label="Expected listing" value={rupee(d.estListingPrice)} strong />
          <Cell label="Listing gain" value={pct(d.estGainPct)} tone={toneOf(d.estGainPct)} />
          <Cell label="GMP per lot" value={signedRupee(d.gainPerLot)} tone={toneOf(d.gainPerLot)} />
          <Cell label={reference} value={rupee(referencePrice(ipo))} />
        </dl>
      </div>

      <ul className="t-small mt-6 space-y-1 border-t border-line pt-4 text-faint">
        {d.pctMismatch && (
          <li>The data provider&apos;s own GMP percentage ({pct(ipo.gmp!.providerPct)}) differs from the figure calculated here; treat both with caution.</li>
        )}
        <li>Estimated price = reference price + GMP. Estimated gain % = GMP ÷ reference price × 100.</li>
      </ul>
    </GlassPanel>
  );
}

function Cell({ label, value, tone = "none", strong = false }: { label: string; value: string | null; tone?: ReturnType<typeof toneOf>; strong?: boolean }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface p-4 transition-colors sm:p-5 duration-300 hover:border-line-strong hover:bg-[var(--surface-hover)]">
      <dt className="t-caption">{label}</dt>
      <dd className={`t-metric mt-2 ${strong ? "text-2xl sm:text-3xl" : "text-xl sm:text-2xl"} ${value === null ? "!text-sm !font-normal text-faint" : tone === "none" ? "" : TONE_TEXT[tone]}`}>
        {value === null ? "Not available" : <Odometer value={value} />}
      </dd>
    </div>
  );
}
