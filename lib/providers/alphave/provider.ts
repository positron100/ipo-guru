import type { Ipo } from "../../types.ts";
import type { GmpData, IpoDataProvider, IpoListResult } from "../types.ts";
import { AlphaveClient } from "./client.ts";
import { origin, parseCatalog, parseDetail, validSlug } from "./parse.ts";

interface Entry<T> {
  value?: T;
  nextRefresh: number;
  pending?: Promise<T>;
}

/** Development-only cache. The production provider and Runtime Cache are independent. */
export class AlphaveProvider implements IpoDataProvider {
  readonly name = "Alphave";
  readonly url = origin + "/ipo";
  readonly capabilities = { details: true, gmpHistory: true, subscription: true };
  private readonly catalog: Entry<IpoListResult> = { nextRefresh: 0 };
  private readonly details = new Map<string, Entry<Ipo>>();
  private readonly client: Pick<AlphaveClient, "page">;

  constructor(client: Pick<AlphaveClient, "page"> = new AlphaveClient()) {
    this.client = client;
  }

  fetchUpcomingIpos(): Promise<IpoListResult> {
    return this.cached(this.catalog, 300_000, async () => {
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
    const ttl = { open: 300_000, upcoming: 1_800_000, closed: 900_000, listed: 86_400_000 }[base.status];
    return this.cached(entry, ttl, async () => parseDetail(await this.client.page(`/ipo/${slug}`), slug, new Date()));
  }

  async fetchGmp(slug: string): Promise<GmpData | null> {
    const ipo = await this.fetchIpoDetails(slug);
    return ipo ? { current: ipo.gmp, history: ipo.history ?? [] } : null;
  }

  async fetchSubscription(slug: string) {
    return (await this.fetchIpoDetails(slug))?.subscription ?? null;
  }

  private async cached<T>(entry: Entry<T>, ttl: number, refresh: () => Promise<T>): Promise<T> {
    if (entry.pending) return entry.pending;
    if (entry.value !== undefined && Date.now() < entry.nextRefresh) return entry.value;
    entry.pending = (async () => {
      try {
        entry.value = await refresh();
        entry.nextRefresh = Date.now() + ttl;
        return entry.value;
      } catch (error) {
        if (entry.value === undefined) throw error;
        entry.nextRefresh = Date.now() + 60_000;
        return entry.value;
      } finally {
        entry.pending = undefined;
      }
    })();
    return entry.pending;
  }
}
