import { load } from "cheerio";
import { istToday, resolveStatus } from "../../ipoguru-normalize.ts";
import type { Ipo, IpoStatus, SubscriptionData } from "../../types.ts";
import { ProviderError } from "../types.ts";

export const origin = "https://www.alphave.in";
export const validSlug = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

type RecordData = Record<string, unknown>;
const object = (value: unknown): value is RecordData =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const records = (value: unknown): RecordData[] => Array.isArray(value) ? value.filter(object) : [];
const fields = (value: unknown): RecordData => object(value) ? value : {};
const label = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const positive = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
const shares = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value) ? value : null;
const timestamp = (value: unknown) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
  date(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const categories = ["qib", "nii", "bnii", "snii", "retail", "employee", "shareholder", "total"] as const;
const dayLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function readCategories(row: RecordData): Record<string, number> {
  const result: Record<string, number> = {};
  for (const key of categories) {
    const value = number(row[key]);
    if (value !== null && value >= 0) result[key] = value;
  }
  return result;
}

/** Decode the public HTML's Flight props as JSON. Never evaluate scripts or request RSC URLs. */
function payloads($: ReturnType<typeof load>): unknown[] {
  let stream = "";
  for (const script of $("script").toArray()) {
    const match = $(script).html()?.match(/^\s*self\.__next_f\.push\((\[1,"[^\r\n]*"\])\)\s*;?\s*$/);
    if (!match) continue;
    try { stream += JSON.parse(match[1])[1]; } catch { /* Ignore malformed chunks. */ }
  }
  const found: unknown[] = [];
  function visit(value: unknown): void {
    if (!Array.isArray(value)) return;
    if (value[0] === "$" && object(value[3]) && "initial" in value[3]) {
      found.push(value[3].initial);
      return;
    }
    for (const child of value) visit(child);
  }
  // JSON rows can immediately follow length-prefixed text rows. Match the row ID,
  // then let JSON.parse validate the entire candidate up to the newline.
  for (const match of stream.matchAll(/(?:^|\n|[}\]])[a-f0-9]+:(\[[^\n]*)/g)) {
    try { visit(JSON.parse(match[1])); } catch { /* Ignore non-JSON Flight rows. */ }
  }
  return found;
}

function applications($: ReturnType<typeof load>) {
  const result = new Map<string, { lot: number | null; minimum: number }>();
  $("tr").each((_, row) => {
    const href = $(row).find('a[href^="/ipo/"]').first().attr("href");
    const slug = href?.split("/")[2];
    if (!validSlug(slug)) return;
    const text = $(row).children("td").eq(3).children().last().text().trim();
    const multiple = text.match(/^([\d,]+)\s*sh\s*·\s*(\d+)\s*lots?$/i);
    const single = text.match(/^([\d,]+)\s*sh\s*\/\s*lot$/i);
    const minimum = shares(Number((multiple?.[1] ?? single?.[1] ?? "").replaceAll(",", "")));
    if (minimum === null) return;
    result.set(slug, { minimum, lot: shares(minimum / Number(multiple?.[2] ?? 1)) });
  });
  return result;
}

function normalize(raw: RecordData, now: Date, application?: { lot: number | null; minimum: number }): Ipo | null {
  const { slug } = raw;
  const name = label(raw.name);
  const states: readonly string[] = ["filed", "upcoming", "open", "closed", "allotted", "listed"];
  if (!validSlug(slug) || !name || typeof raw.status !== "string" || !states.includes(raw.status)) return null;
  const board = raw.type === "sme" ? "SME" : raw.type === "mainboard" ? "MAINBOARD" : null;
  const timetable = fields(raw.timetable);
  const dates = {
    open: date(raw.openDate), close: date(raw.closeDate) ?? date(timetable.close),
    allotment: date(timetable.allotment), refund: date(timetable.refund), demat: date(timetable.credit),
    listing: date(raw.listingDate) ?? date(timetable.listing),
  };
  const fallback = (raw.status === "filed" ? "upcoming" : raw.status === "allotted" ? "closed" : raw.status) as IpoStatus;
  const status = resolveStatus(fallback, raw.status === "listed", dates, istToday(now));
  const priceBand = { min: positive(raw.priceLow), max: positive(raw.priceHigh) };
  const listingPrice = positive(raw.listingPrice);
  const issuePrice = positive(raw.issuePrice);
  const gmpValue = number(raw.gmp);
  const gmpTime = timestamp(raw.gmpAsOf);
  const latest = fields(raw.subscription);
  const updatedAt = timestamp(latest.asOf);
  const readings = records(raw.gmpTrail).flatMap((point) => {
    const observedAt = timestamp(point.date);
    const gmp = number(point.gmp);
    return observedAt && gmp !== null ? [{ observedAt, gmp, providerPct: number(point.pct), source: "Alphave" }] : [];
  }).sort((a, b) => b.observedAt.localeCompare(a.observedAt));
  const seenDays = new Set<string>();
  const history = readings.filter(({ observedAt }) => {
    const day = istToday(new Date(observedAt));
    if (seenDays.has(day)) return false;
    seenDays.add(day);
    return true;
  });
  const days = records(raw.subscriptionHistory).flatMap((row) => {
    const day = date(row.date);
    const values = readCategories(row);
    return day && Object.keys(values).length ? [{ day, categories: values, updatedAt: timestamp(row.asOf) }] : [];
  }).sort((a, b) => a.day.localeCompare(b.day)).map(({ day, categories, updatedAt }) =>
    ({ day: null, label: dayLabel.format(new Date(day)), categories, updatedAt }));
  const latestValues = readCategories(latest);
  const subscription: SubscriptionData | undefined = days.length || Object.keys(latestValues).length
    ? { days, latest: latestValues, updatedAtLabel: null, updatedAt } : undefined;
  const ofs = number(raw.ofsCr);
  return {
    slug, name, board, status, dates, priceBand,
    issueSizeCr: number(raw.issueSizeCr), freshIssueCr: number(raw.freshCr),
    offerForSale: ofs !== null ? { raw: `₹${ofs} Cr`, cr: ofs } : null,
    lotSize: application?.lot ?? (board === "MAINBOARD" ? shares(raw.lotSize) : null),
    minimumApplicationShares: application?.minimum ?? (board === "SME" ? shares(raw.lotSize) : undefined),
    listingExchange: label(raw.exchange),
    gmp: gmpValue !== null && (gmpValue !== 0 || gmpTime || number(raw.gmpImpliedPct) === 0)
      ? { value: gmpValue, providerPct: number(raw.gmpImpliedPct), updatedAt: gmpTime, source: "Alphave" } : null,
    listing: { issuePrice, listingPrice, gainPct: issuePrice && listingPrice ? (listingPrice - issuePrice) / issuePrice * 100 : null },
    subscriptionTotalX: latestValues.total ?? null, subscription, history,
  };
}

export function parseCatalog(html: string, now: Date): Ipo[] {
  const $ = load(html);
  const applicationsBySlug = applications($);
  const results = payloads($).flatMap((payload) =>
    records(payload).flatMap((raw) => {
      const ipo = normalize(raw, now, validSlug(raw.slug) ? applicationsBySlug.get(raw.slug) : undefined);
      return ipo ? [ipo] : [];
    }));
  if (!results.length) throw new ProviderError("parse", "Alphave catalog payload is empty or malformed");
  return results;
}

export function parseDetail(html: string, slug: string, now: Date): Ipo {
  const $ = load(html);
  for (const payload of payloads($)) {
    if (!object(payload) || payload.slug !== slug) continue;
    const ipo = normalize(payload, now);
    if (!ipo) continue;
    if (ipo.status === "listed" && ipo.listing.listingPrice !== null && ipo.listing.issuePrice === null) {
      // Confirm the reference from the rendered listing outcome when the props
      // only carry the listing trade. Never promote the upper band to a final price.
      for (const paragraph of $("main p").toArray()) {
        const match = $(paragraph).text().match(/\blisted at ₹([\d,.]+)\b.*?₹([\d,.]+)\s+issue price\b/i);
        if (!match || Number(match[1].replaceAll(",", "")) !== ipo.listing.listingPrice) continue;
        const issuePrice = positive(Number(match[2].replaceAll(",", "")));
        if (issuePrice === null) continue;
        ipo.listing.issuePrice = issuePrice;
        ipo.listing.gainPct = (ipo.listing.listingPrice - issuePrice) / issuePrice * 100;
        break;
      }
    }
    return ipo;
  }
  throw new ProviderError("parse", "Alphave detail payload is missing or malformed");
}
