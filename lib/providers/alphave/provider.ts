import type { Ipo } from "../../types.ts";
import type { GmpData, IpoDataProvider, IpoListResult } from "../types.ts";
import { AlphaveClient } from "./client.ts";
import { origin, parseCatalog, parseDetail, validSlug } from "./parse.ts";

interface Entry<T> {
  value?: T;
  failure?: { error: unknown };
  nextRefresh: number;
  pending?: Promise<T>;
}

type DataCache = <T>(key: string, seconds: number, load: () => Promise<T>) => Promise<T>;

/** The local memo coalesces requests and retains last-good records during refresh failures. */
export class AlphaveProvider implements IpoDataProvider {
  readonly name = "Alphave";
  readonly url = origin + "/ipo";
  readonly capabilities = { details: true, gmpHistory: true, subscription: true };
  private readonly catalog: Entry<IpoListResult> = { nextRefresh: 0 };
  private readonly details = new Map<string, Entry<Ipo>>();
  private readonly client: Pick<AlphaveClient, "page">;
  private readonly dataCache?: DataCache;

  constructor(
    client: Pick<AlphaveClient, "page"> = new AlphaveClient(),
    dataCache?: DataCache,
  ) {
    this.client = client;
    this.dataCache = dataCache;
  }

  fetchUpcomingIpos(): Promise<IpoListResult> {
    return this.cached(this.catalog, "catalog", 300, async () => {
      const html = await this.client.page("/ipo");
      const now = new Date();
      return { ipos: parseCatalog(html, now), fetchedAt: now.toISOString() };
    });
  }

  async fetchIpoDetails(slug: string): Promise<Ipo | null> {
    if (!validSlug(slug)) return null;
    const catalog = await this.fetchUpcomingIpos();
    const base = catalog.ipos.find((ipo) => ipo.slug === slug);
    if (!base) return null;
    const entry = this.details.get(slug) ?? { nextRefresh: 0 };
    this.details.set(slug, entry);
    const ttl = { open: 300, upcoming: 1800, closed: 900, listed: 86_400 }[base.status];
    return this.cached(entry, `detail:${slug}`, ttl, async () =>
      parseDetail(await this.client.page(`/ipo/${slug}`), slug, new Date()));
  }

  async fetchGmp(slug: string): Promise<GmpData | null> {
    const ipo = await this.fetchIpoDetails(slug);
    return ipo ? { current: ipo.gmp, history: ipo.history ?? [] } : null;
  }

  async fetchSubscription(slug: string) {
    return (await this.fetchIpoDetails(slug))?.subscription ?? null;
  }

  private async cached<T>(entry: Entry<T>, key: string, seconds: number, refresh: () => Promise<T>): Promise<T> {
    if (entry.pending) return entry.pending;
    if (Date.now() < entry.nextRefresh) {
      if (entry.failure) throw entry.failure.error;
      if (entry.value !== undefined) return entry.value;
    }
    entry.pending = (async () => {
      try {
        // Cache parsed data only. A failed parse rejects the cache loader, so
        // an invalid HTTP 200 cannot replace a previously valid result.
        entry.value = await (this.dataCache ? this.dataCache(key, seconds, refresh) : refresh());
        entry.failure = undefined;
        // Let the persistent cache determine freshness. A short local memo also
        // prevents repeated revalidation if Next serves a stale cache entry.
        entry.nextRefresh = Date.now() + (this.dataCache ? Math.min(seconds, 60) : seconds) * 1000;
        return entry.value;
      } catch (error) {
        entry.nextRefresh = Date.now() + 60_000;
        if (entry.value === undefined) {
          entry.failure = { error };
          throw error;
        }
        return entry.value;
      } finally {
        entry.pending = undefined;
      }
    })();
    return entry.pending;
  }
}
