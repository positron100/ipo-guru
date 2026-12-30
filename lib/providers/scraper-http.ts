import { isAllowed, parseRobots } from "./ipowatch/robots.ts";
import type { RobotsRules } from "./ipowatch/robots.ts";
import { ProviderError } from "./types.ts";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const CACHE_HIT_MS = 25;
const MEMO_MAX = 120;
const CHALLENGE = /just a moment\.\.\.|cf-browser-verification|cf-chl-|attention required! \| cloudflare/i;

interface Memo {
  entries: Map<string, { exp: number; value: Promise<string | null> }>;
}
const memo = ((globalThis as { __ipoWatchMemo?: Memo }).__ipoWatchMemo ??= { entries: new Map() });

interface Options {
  origin: string;
  name: string;
  userAgent: string;
  timeoutMs: number;
  minRequestGapMs: number;
  maxRetries: number;
  blockedBackoffSeconds: number;
  /** Where only parsed data is cached, deny redirects and stop all upstream reads on access denial. */
  strictAccess?: boolean;
}

/** Shared request queue, robots rules, timeout, retry, and cache policy for public HTML sources. */
export class ScraperHttpClient {
  private blockedUntil = 0;
  private lastNetworkAt = 0;
  private robots: { rules: RobotsRules; expires: number } | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly options: Options;
  private readonly fetcher: typeof fetch;

  constructor(options: Options, fetcher: typeof fetch = fetch) {
    this.options = options;
    this.fetcher = fetcher;
  }

  getHtml(url: string, revalidate: number, listing = false): Promise<string | null> {
    const result = this.queue.then(() => this.fetchPage(url, revalidate, listing));
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async fetchPage(url: string, revalidate: number, listing: boolean): Promise<string | null> {
    const { name, origin, strictAccess } = this.options;
    const target = new URL(url);
    if (target.origin !== new URL(origin).origin) {
      throw new ProviderError("config", `Invalid ${name} page origin`);
    }
    // Legacy listing reads can still reach the Next data cache during a pause.
    if ((!listing || strictAccess) && Date.now() < this.blockedUntil) {
      throw new ProviderError("blocked", `${name} requests are paused after an access error`);
    }
    const rules = await this.getRobots();
    if (!isAllowed(rules, target.pathname)) throw new ProviderError("blocked", `robots.txt disallows ${url}`);

    const html = strictAccess ? await this.request(url, "text/html", revalidate)
      : await this.memoised(url, revalidate, () => this.request(url, "text/html", revalidate));
    if (html === null) return null;
    if (CHALLENGE.test(html) || (!strictAccess && html.length < 500)) {
      this.blockedUntil = strictAccess ? Infinity : Date.now() + this.options.blockedBackoffSeconds * 1000;
      throw new ProviderError("blocked", `${name} returned a bot-challenge or empty page for ${url}`);
    }
    return html;
  }

  private memoised(url: string, ttl: number, load: () => Promise<string | null>): Promise<string | null> {
    const hit = memo.entries.get(url);
    if (hit && hit.exp > Date.now()) return hit.value;
    const value = load();
    memo.entries.set(url, { exp: Date.now() + ttl * 1000, value });
    value.catch(() => { if (memo.entries.get(url)?.value === value) memo.entries.delete(url); });
    if (memo.entries.size > MEMO_MAX) memo.entries.delete(memo.entries.keys().next().value!);
    return value;
  }

  private async getRobots(): Promise<RobotsRules> {
    if (this.robots && this.robots.expires > Date.now()) return this.robots.rules;
    const { origin, name, strictAccess, userAgent } = this.options;
    const body = await this.request(`${origin}/robots.txt`, "text/plain", 86_400);
    if (strictAccess && (!body || !/^\s*user-agent\s*:/im.test(body))) {
      throw new ProviderError("parse", `Invalid ${name} robots.txt`);
    }
    const rules = parseRobots(body ?? "", strictAccess ? userAgent : "*");
    this.robots = { rules, expires: strictAccess ? Date.now() + 3_600_000 : Infinity };
    return rules;
  }

  private async request(url: string, mime: string, revalidate: number): Promise<string | null> {
    const { name, userAgent, minRequestGapMs, timeoutMs, maxRetries, blockedBackoffSeconds, strictAccess } = this.options;
    for (let attempt = 0; ; attempt++) {
      const wait = this.lastNetworkAt + minRequestGapMs - Date.now();
      if (wait > 0) await sleep(wait);
      const startedAt = Date.now();
      try {
        const cache = strictAccess
          ? { cache: "no-store" as const, redirect: "manual" as const }
          : { next: { revalidate, tags: ["ipowatch"] } };
        const res = await this.fetcher(url, {
          ...cache,
          headers: { "user-agent": userAgent, accept: strictAccess ? mime : "text/html,text/plain" },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (strictAccess || Date.now() - startedAt >= CACHE_HIT_MS) this.lastNetworkAt = Date.now();

        const retry = res.headers.get("retry-after");
        const denied = res.status === 403 ||
          (strictAccess && (res.status === 401 || res.headers.get("cf-mitigated") === "challenge"));
        const limited = res.status === 429 || (strictAccess && res.status === 503 && retry !== null);
        if (denied || limited) {
          const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000
            : retry ? Date.parse(retry) - Date.now() : 0;
          this.blockedUntil = strictAccess && denied ? Infinity
            : Date.now() + Math.max(blockedBackoffSeconds * 1000, strictAccess && !Number.isNaN(delay) ? delay : 0);
          await res.body?.cancel().catch(() => undefined);
          throw new ProviderError("blocked", `${name} ${url} -> HTTP ${res.status}`);
        }
        if (res.status === 404) return null;
        if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
        if (!res.ok) throw new ProviderError("unavailable", `${name} ${url} -> HTTP ${res.status}`);
        if (strictAccess && !res.headers.get("content-type")?.toLowerCase().startsWith(mime)) {
          throw new ProviderError("parse", `Unexpected ${name} content type`);
        }
        return await res.text();
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        this.lastNetworkAt = Date.now();
        if (attempt < maxRetries) {
          await sleep(strictAccess ? 500 * 2 ** attempt : 2000 * (attempt + 1));
          continue;
        }
        this.blockedUntil = Math.max(this.blockedUntil, Date.now() + 60_000);
        const message = error instanceof Error ? error.message : String(error);
        throw new ProviderError("unavailable", `${name} ${url} unreachable: ${message}`);
      }
    }
  }
}
