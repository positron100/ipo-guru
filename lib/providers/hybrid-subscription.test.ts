import assert from "node:assert/strict";
import test from "node:test";
import { withIpoWatchSubscription } from "./hybrid-subscription.ts";
import type { PageFetcher } from "./ipowatch/provider.ts";
import type { IpoDataProvider } from "./types.ts";

const SUB_PAGE_HTML = `
<html><body>
  <table>
    <thead><tr><th>Category</th><th>Day 1</th><th>Day 2</th></tr></thead>
    <tbody>
      <tr><td>QIB</td><td>1.2x</td><td>5.4x</td></tr>
      <tr><td>NII</td><td>2.5x</td><td>8.1x</td></tr>
      <tr><td>Retail</td><td>4.0x</td><td>11.2x</td></tr>
      <tr><td>Total</td><td>2.8x</td><td>8.6x</td></tr>
    </tbody>
  </table>
</body></html>
`;

const OVERVIEW_HTML = `
<html><body>
  <table>
    <thead><tr><th>IPO Name</th><th>QIB</th><th>NII</th><th>Retail</th><th>Total</th></tr></thead>
    <tbody>
      <tr>
        <td><a href="https://ipowatch.in/acme-ipo/">Acme Limited</a></td>
        <td>3.1x</td><td>4.2x</td><td>6.5x</td><td>4.8x</td>
      </tr>
    </tbody>
  </table>
</body></html>
`;

const baseProvider: IpoDataProvider = {
  name: "IPO Guru",
  url: "https://www.ipoguru.in",
  capabilities: { details: false, gmpHistory: false, subscription: false },
  fetchUpcomingIpos: async () => ({ ipos: [], fetchedAt: "2026-12-10T00:00:00.000Z" }),
  fetchIpoDetails: async () => null,
  fetchGmp: async () => null,
  fetchSubscription: async () => null,
};

test("withIpoWatchSubscription delegates non-subscription methods and enables subscription capability", async () => {
  const fetcher: PageFetcher = { getHtml: async () => null };
  const hybrid = withIpoWatchSubscription(baseProvider, fetcher);

  assert.equal(hybrid.name, "IPO Guru");
  assert.equal(hybrid.url, "https://www.ipoguru.in");
  assert.deepEqual(hybrid.capabilities, { details: false, gmpHistory: false, subscription: true });
  const list = await hybrid.fetchUpcomingIpos();
  assert.deepEqual(list, { ipos: [], fetchedAt: "2026-12-10T00:00:00.000Z" });
  assert.equal(await hybrid.fetchIpoDetails("acme-ipo"), null);
  assert.equal(await hybrid.fetchGmp("acme-ipo"), null);
});

test("withIpoWatchSubscription normalizes slug without -ipo and parses per-IPO subscription page", async () => {
  const calls: string[] = [];
  const fetcher: PageFetcher = {
    getHtml: async (url) => {
      calls.push(url);
      return url.includes("acme-tech-ipo-subscription-status") ? SUB_PAGE_HTML : null;
    },
  };
  const hybrid = withIpoWatchSubscription(baseProvider, fetcher);
  const sub = await hybrid.fetchSubscription("acme-tech");

  assert.ok(sub);
  assert.equal(calls[0], "https://ipowatch.in/acme-tech-ipo-subscription-status/");
  assert.equal(sub.days.length, 2);
  assert.equal(sub.latest.qib, 5.4);
  assert.equal(sub.latest.retail, 11.2);
  assert.equal(sub.latest.total, 8.6);
});

test("withIpoWatchSubscription falls back to overview table when direct slug 404s", async () => {
  const fetcher: PageFetcher = {
    getHtml: async (url, kind) => {
      if (kind === "overview") return OVERVIEW_HTML;
      return null;
    },
  };
  const hybrid = withIpoWatchSubscription(baseProvider, fetcher);
  const sub = await hybrid.fetchSubscription("acme-limited");

  assert.ok(sub);
  assert.equal(sub.days.length, 0);
  assert.equal(sub.latest.qib, 3.1);
  assert.equal(sub.latest.nii, 4.2);
  assert.equal(sub.latest.retail, 6.5);
  assert.equal(sub.latest.total, 4.8);
});

test("withIpoWatchSubscription returns null gracefully when fetcher throws", async () => {
  const warnings: unknown[] = [];
  const fetcher: PageFetcher = {
    getHtml: async () => {
      throw new Error("blocked");
    },
  };
  const hybrid = withIpoWatchSubscription(baseProvider, fetcher, {
    logger: { warn: (...args) => warnings.push(args) },
  });

  const sub = await hybrid.fetchSubscription("acme-ipo");
  assert.equal(sub, null);
  assert.equal(warnings.length, 1);
});
