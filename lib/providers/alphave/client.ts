import { isAllowed, parseRobots } from "../ipowatch/robots.ts";
import { ProviderError } from "../types.ts";
import { origin } from "./parse.ts";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const userAgent = "IpoGmpDesk-Alphave-Poc/0.1";
const pathPattern = /^\/ipo(?:\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:gmp|subscription-status|allotment-status|drhp))?)?$/;

export class AlphaveClient {
  private queue: Promise<unknown> = Promise.resolve();
  private nextRequest = 0;
  private blockedUntil = 0;
  private robots: { rules: ReturnType<typeof parseRobots>; expires: number } | undefined;
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;
  private readonly gapMs: number;

  constructor(fetcher: typeof fetch = fetch, timeoutMs = 8_000, gapMs = 3_000) {
    this.fetcher = fetcher;
    this.timeoutMs = timeoutMs;
    this.gapMs = gapMs;
  }

  page(path: string): Promise<string> {
    if (!pathPattern.test(path)) return Promise.reject(new ProviderError("config", "Invalid Alphave public page path"));
    const request = this.queue.then(async () => {
      if (!this.robots || Date.now() >= this.robots.expires) {
        const body = await this.request("/robots.txt", "text/plain");
        if (!/^\s*user-agent\s*:/im.test(body)) throw new ProviderError("parse", "Invalid Alphave robots.txt");
        this.robots = { rules: parseRobots(body, userAgent), expires: Date.now() + 3_600_000 };
      }
      if (!isAllowed(this.robots.rules, path)) throw new ProviderError("blocked", "Alphave robots.txt disallows this page");
      return this.request(path, "text/html");
    });
    this.queue = request.catch(() => undefined);
    return request;
  }

  private async request(path: string, mime: string): Promise<string> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (Date.now() < this.blockedUntil) throw new ProviderError("blocked", "Alphave requests are paused");
      await pause(Math.max(0, this.nextRequest - Date.now()));
      this.nextRequest = Date.now() + this.gapMs;
      try {
        const res = await this.fetcher(origin + path, {
          cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(this.timeoutMs),
          headers: { "User-Agent": userAgent, Accept: mime },
        });
        const retry = res.headers.get("retry-after");
        const rateLimited = res.status === 429 || (res.status === 503 && retry !== null);
        const denied = [401, 403].includes(res.status) || res.headers.get("cf-mitigated") === "challenge";
        if (denied || rateLimited) {
          const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000
            : retry ? Date.parse(retry) - Date.now() : 0;
          this.blockedUntil = denied ? Infinity : Date.now() + Math.max(60_000, Number.isNaN(delay) ? 0 : delay);
          await res.body?.cancel();
          throw new ProviderError("blocked", `Alphave denied or rate-limited the request (HTTP ${res.status})`);
        }
        if (!res.ok) {
          await res.body?.cancel();
          if (res.status >= 500) throw new Error(`Upstream HTTP ${res.status}`);
          throw new ProviderError("unavailable", `Alphave returned HTTP ${res.status}`);
        }
        if (!res.headers.get("content-type")?.toLowerCase().startsWith(mime)) {
          await res.body?.cancel();
          throw new ProviderError("parse", "Unexpected Alphave content type");
        }
        return await res.text();
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        if (attempt === 1) throw new ProviderError("unavailable", "Alphave request failed after retry");
        await pause(500 * 2 ** attempt);
      }
    }
    throw new ProviderError("unavailable", "Alphave request failed");
  }
}
