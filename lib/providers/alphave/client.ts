import { ScraperHttpClient } from "../scraper-http.ts";
import { ProviderError } from "../types.ts";
import { origin } from "./parse.ts";

const pathPattern = /^\/ipo(?:\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:gmp|subscription-status|allotment-status|drhp))?)?$/;

export class AlphaveClient {
  private readonly client: ScraperHttpClient;

  constructor(fetcher: typeof fetch = fetch, timeoutMs = 8_000, minRequestGapMs = 3_000) {
    this.client = new ScraperHttpClient({
      origin, name: "Alphave", userAgent: "IpoGmpDesk-Alphave-Poc/0.1",
      timeoutMs, minRequestGapMs, maxRetries: 1, blockedBackoffSeconds: 60, strictAccess: true,
    }, fetcher);
  }

  async page(path: string): Promise<string> {
    if (!pathPattern.test(path)) throw new ProviderError("config", "Invalid Alphave public page path");
    const html = await this.client.getHtml(origin + path, 0);
    if (html === null) throw new ProviderError("unavailable", "Alphave public page was not found");
    return html;
  }
}
