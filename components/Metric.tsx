import { Icon, type IconName } from "@/components/Icon";
import { GlowCard } from "@/components/glass/Glass";
import { NA } from "@/lib/format";
import { Odometer } from "@/components/Odometer";

/**
 * Metric tile. `size="lg"` dominates (hero metrics); `sm` is the quiet detail tile.
 * Missing values read "Not available", never 0.
 */
export function Metric({
  label, value, sub, icon, size = "md", className = "",
}: { label: string; value: string | null; sub?: string | null; icon?: IconName; size?: "sm" | "md" | "lg"; index?: number; className?: string }) {
  const big = size === "lg" ? "text-4xl sm:text-5xl lg:text-6xl" : size === "md" ? "text-2xl sm:text-3xl lg:text-4xl" : "text-lg sm:text-xl";
  return (
    <GlowCard className={`flex h-full flex-col justify-between gap-4 sm:gap-5 ${size === "sm" ? "p-4 sm:p-5" : "p-4 sm:p-6 lg:p-8"} ${className}`}>
      <div className="flex items-center gap-2 text-faint">
        {icon && <Icon name={icon} size={16} className="ico-pop" />}
        <p className="t-caption">{label}</p>
      </div>
      <div>
        <p className={`t-metric ${big} ${value === null ? "!text-base !font-normal text-faint" : ""}`}>{value === null ? NA : /\d/.test(value) ? <Odometer value={value} /> : value}</p>
        {sub && <p className="t-small mt-2 text-faint">{sub}</p>}
      </div>
    </GlowCard>
  );
}
