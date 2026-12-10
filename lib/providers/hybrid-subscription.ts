import type { SubscriptionData } from "../types.ts";
import type { IpoDataProvider } from "./types.ts";
import type { Logger, PageFetcher } from "./ipowatch/provider.ts";
import { parseSubscriptionOverview } from "./ipowatch/listing-parser.ts";
import { parseSubscriptionPage } from "./ipowatch/subscription-parser.ts";
import { LISTING_URLS, isValidSlug, subscriptionUrl } from "./ipowatch/urls.ts";

function toWatchSlug(slug: string): string | null {
  const s = slug.trim().toLowerCase();
  if (!s) return null;
  if (isValidSlug(s)) return s;
  const withSuffix = `${s}-ipo`;
  return isValidSlug(withSuffix) ? withSuffix : null;
}

function canonicalKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/-(?:ipo|limited|ltd|india)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Wraps any base IPO provider (e.g. IPO Guru) to fetch category-wise subscription
 * breakdowns from IPO Watch while keeping all other data on the base provider.
 */
export function withIpoWatchSubscription(
  base: IpoDataProvider,
  fetcher: PageFetcher,
  opts: { logger?: Logger; now?: () => Date } = {},
): IpoDataProvider {
  const log = opts.logger ?? console;
  const now = opts.now ?? (() => new Date());

  const tryDirect = async (watchSlug: string): Promise<SubscriptionData | null> => {
    const html = await fetcher.getHtml(subscriptionUrl(watchSlug), "subscription");
    return html === null ? null : parseSubscriptionPage(html);
  };

  return {
    name: base.name,
    url: base.url,
    capabilities: { ...base.capabilities, subscription: true },
    fetchUpcomingIpos: () => base.fetchUpcomingIpos(),
    fetchIpoDetails: (slug) => base.fetchIpoDetails(slug),
    fetchGmp: (slug) => base.fetchGmp(slug),

    async fetchSubscription(slug: string): Promise<SubscriptionData | null> {
      try {
        const directSlug = toWatchSlug(slug);
        if (directSlug) {
          const direct = await tryDirect(directSlug);
          if (direct) return direct;
        }

        const overviewHtml = await fetcher.getHtml(LISTING_URLS.subscription, "overview");
        if (!overviewHtml) return null;

        const rows = parseSubscriptionOverview(overviewHtml, now());
        const targetKey = canonicalKey(slug);
        const match = rows.find((r) => canonicalKey(r.slug) === targetKey || canonicalKey(r.name) === targetKey);
        if (!match) return null;

        if (match.slug !== directSlug) {
          const full = await tryDirect(match.slug);
          if (full) return full;
        }

        return { days: [], latest: match.categories, updatedAtLabel: match.updatedAtLabel };
      } catch (e) {
        log.warn(`[ipowatch] subscription fetch failed (${slug}):`, e instanceof Error ? e.message : e);
        return null;
      }
    },
  };
}
