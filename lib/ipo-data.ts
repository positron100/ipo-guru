import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { connection } from "next/server";
import { alphaveBlockReason, ipoConfig, scraperBlockReason } from "./config";
import { IpoService } from "./ipo-service";
import type { IpoList } from "./ipo-service";
import { IpoGuruProvider } from "./providers/ipoguru-provider";
import { IpoGuruCachedProvider } from "./providers/ipoguru-cache";
import { IpoWatchHttpClient } from "./providers/ipowatch/client";
import { IpoWatchProvider } from "./providers/ipowatch/provider";
import { AlphaveProvider } from "./providers/alphave/provider";
import { ProviderError } from "./providers/types";
import type { IpoDataProvider } from "./providers/types";
import type { Ipo } from "./types";

/** Pick the provider from IPO_DATA_PROVIDER. Pages and components only ever see IpoService. */
export function createProvider(env = ipoConfig()): IpoDataProvider {
  switch (env.provider) {
    case "alphave": {
      const onVercel = process.env.VERCEL === "1";
      const blocked = alphaveBlockReason(env, process.env.NODE_ENV, onVercel);
      if (blocked) throw new ProviderError("config", blocked);
      if (!onVercel && process.env.NODE_ENV === "development") return new AlphaveProvider();
      return new AlphaveProvider(undefined, (key, seconds, load) =>
        unstable_cache(load, ["alphave-v1", onVercel ? process.env.VERCEL_ENV ?? "vercel" : "local", key], {
          revalidate: seconds,
          tags: ["alphave"],
        })());
    }
    case "ipoguru":
      // Production pages must never trigger API calls. The daily cron route is
      // the only production code path that instantiates IpoGuruProvider directly.
      return process.env.NODE_ENV === "production" ? new IpoGuruCachedProvider() : new IpoGuruProvider();
    case "ipowatch": {
      const blocked = scraperBlockReason(env, process.env.NODE_ENV);
      if (blocked) throw new ProviderError("config", blocked);
      return new IpoWatchProvider(new IpoWatchHttpClient());
    }
    default:
      throw new ProviderError("config", `Unknown IPO_DATA_PROVIDER "${env.provider}" (expected ipoguru, ipowatch or alphave)`);
  }
}

// One service per server process, so provider state (rate-limit back-offs, request spacing) is shared.
let service: IpoService | null = null;
const getService = (): IpoService => (service ??= new IpoService(createProvider()));

/** Attribution for the active provider. No network access. */
export function getSource(): { name: string; url: string; enriched: boolean } {
  try {
    return getService().source;
  } catch {
    return { name: "our data provider", url: "/", enriched: false };
  }
}

/**
 * Collection pages can still render useful, explicit empty states while an external
 * provider is down. Detail routes keep their stricter behavior so an unknown IPO
 * is not mistaken for a valid page.
 */
export const getAllIpos = cache(async (): Promise<IpoList> => {
  // The shared layout can render during builds. Wait for a visitor before any
  // opted-in Alphave request, including reads initiated by that layout.
  const env = ipoConfig();
  if (env.provider === "alphave" && !alphaveBlockReason(env, process.env.NODE_ENV, process.env.VERCEL === "1")) {
    await connection();
  }
  try {
    return await getService().list();
  } catch (error) {
    console.error("[ipo] collection data is temporarily unavailable:", error);
    return { ipos: [], fetchedAt: new Date().toISOString(), available: false };
  }
});
export const getIpo = cache((slug: string): Promise<{ ipo: Ipo; fetchedAt: string } | null> => getService().get(slug));
export const getIpoDetail = cache(async (slug: string): Promise<{ ipo: Ipo; fetchedAt: string } | null> => {
  const active = getService();
  // The app's idle/hover warm-up sends a full HTML request. It can reuse the
  // catalog without collecting details for every issue that happens to be visible.
  if (ipoConfig().provider === "alphave" && (await headers()).get("purpose") === "prefetch") {
    return active.get(slug);
  }
  return active.getDetail(slug);
});
