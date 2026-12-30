import "server-only";
import { ipoConfig } from "../../config";
import { ScraperHttpClient } from "../scraper-http";
import type { PageFetcher, PageKind } from "./provider";
import { IPOWATCH_ORIGIN } from "./urls";

export class IpoWatchHttpClient implements PageFetcher {
  private readonly client = new ScraperHttpClient({
    ...ipoConfig().scraper,
    origin: IPOWATCH_ORIGIN,
    name: "IPO Watch",
  });

  getHtml(url: string, kind: PageKind): Promise<string | null> {
    const cfg = ipoConfig();
    const ttl = kind === "details" ? cfg.detailsRevalidateSeconds
      : kind === "subscription" || kind === "overview" ? cfg.subscriptionRevalidateSeconds : cfg.gmpRevalidateSeconds;
    return this.client.getHtml(url, ttl, kind === "listing" || kind === "overview");
  }
}
