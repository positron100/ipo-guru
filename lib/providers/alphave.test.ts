import assert from "node:assert/strict";
import test from "node:test";
import { deriveIpo } from "../gmp.ts";
import { AlphaveClient } from "./alphave/client.ts";
import { parseCatalog, parseDetail } from "./alphave/parse.ts";
import { AlphaveProvider } from "./alphave/provider.ts";

const now = new Date("2026-08-12T06:00:00Z");
const row = {
  slug: "example-systems", name: "Example Systems", type: "sme", status: "open",
  openDate: "2026-08-10", closeDate: "2026-08-12", priceLow: 90, priceHigh: 100,
  lotSize: 2_400, gmp: 0, gmpAsOf: now.toISOString(),
};
const flight = (initial: unknown) => {
  const data = ["$", "$L1", null, { initial }];
  return `<script>self.__next_f.push(${JSON.stringify([1, `1:${JSON.stringify(data)}\n`])})</script>`;
};
const catalog = flight([row]) +
  '<table><tr><td><a href="/ipo/example-systems">Example</a></td><td></td><td></td><td><span>₹2,40,000</span><span>2400 sh · 2 lots</span></td></tr></table>';

test("Alphave separates application quantity and lot size and retains a timestamped zero", () => {
  const [ipo] = parseCatalog(catalog, now);
  assert.equal(ipo.lotSize, 1200);
  assert.equal(ipo.minimumApplicationShares, 2400);
  assert.equal(deriveIpo(ipo).minInvestment, 240000);
  assert.equal(ipo.gmp?.value, 0);
  assert.equal(ipo.gmp?.updatedAt, now.toISOString());
});

test("Alphave validates detail identity, missing GMP, confirmed pricing and sparse history", () => {
  const detail = flight({
    ...row, issuePrice: 95, listingPrice: 82, gmp: -5,
    gmpTrail: [{ gmp: -5, date: now.toISOString() }, { gmp: 0, date: "invalid" }],
    subscription: { total: 2, asOf: now.toISOString() },
    subscriptionHistory: [{ date: "2026-08-10", qib: 0, total: 2, employee: null, asOf: now.toISOString() }],
  });
  const ipo = parseDetail(detail, row.slug, now);
  assert.equal(deriveIpo(ipo).estListingPrice, 90);
  assert.equal(ipo.listing.listingPrice, 82);
  assert.equal(ipo.history?.length, 1);
  assert.deepEqual(ipo.subscription?.days[0]?.categories, { qib: 0, total: 2 });
  assert.equal(ipo.subscription?.updatedAt, now.toISOString());
  assert.equal(parseDetail(flight({ ...row, gmp: null }), row.slug, now).gmp, null);
  assert.equal(parseDetail(flight({ ...row, gmpAsOf: null }), row.slug, now).gmp, null);
  assert.throws(() => parseDetail(detail, "wrong-slug", now), { kind: "parse" });
  assert.throws(() => parseCatalog(flight([]), now), { kind: "parse" });
  assert.throws(() => parseCatalog("<html>error</html>", now), { kind: "parse" });
});

test("Alphave deduplicates concurrent loads and preserves the last valid catalog on parse failure", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  let calls = 0;
  const provider = new AlphaveProvider({ async page() { return ++calls === 1 ? catalog : "<html>invalid</html>"; } });
  const [first, second] = await Promise.all([provider.fetchUpcomingIpos(), provider.fetchUpcomingIpos()]);
  assert.equal(first, second);
  assert.equal(calls, 1);
  t.mock.timers.tick(300_001);
  assert.equal(await provider.fetchUpcomingIpos(), first);
  assert.equal(calls, 2);
});

test("Alphave uses an explicitly reported final issue price from listing copy", () => {
  const listed = flight({ ...row, status: "listed", listingPrice: 80, gmp: -5 });
  const ipo = parseDetail(listed + "<main><p>Example Systems listed at ₹80, against the ₹95 issue price.</p></main>", row.slug, now);
  assert.equal(ipo.listing.issuePrice, 95);
  assert.equal(deriveIpo(ipo).estListingPrice, 90);
  assert.equal(parseDetail(listed, row.slug, now).listing.issuePrice, null);
});

const robots = "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /backend/\n";
const response = (body: string, status = 200, type = "text/html", extra = {}) =>
  new Response(body, { status, headers: { "content-type": type, ...extra } });

for (const status of [403, 429, 500]) {
  test(`Alphave handles HTTP ${status} within the request budget`, async () => {
    const paths: string[] = [];
    const client = new AlphaveClient(async (input) => {
      const path = new URL(String(input)).pathname;
      paths.push(path);
      return path === "/robots.txt" ? response(robots, 200, "text/plain") : response("", status, "text/html", { "retry-after": "120" });
    }, 1000, 0);
    await assert.rejects(client.page("/ipo"), { kind: status === 500 ? "unavailable" : "blocked" });
    if (status !== 500) await assert.rejects(client.page("/ipo/example-systems"), { kind: "blocked" });
    assert.deepEqual(paths, status === 500 ? ["/robots.txt", "/ipo", "/ipo"] : ["/robots.txt", "/ipo"]);
  });
}

test("Alphave checks specific crawler rules and rejects other routes before sending requests", async () => {
  const paths: string[] = [];
  const client = new AlphaveClient(async (input) => {
    paths.push(new URL(String(input)).pathname);
    return response(robots + "\nUser-agent: IpoGmpDesk-Alphave-Poc\nDisallow: /ipo\n", 200, "text/plain");
  }, 1000, 0);
  await assert.rejects(client.page("/api/ipos"), { kind: "config" });
  await assert.rejects(client.page("/ipo"), { kind: "blocked" });
  assert.deepEqual(paths, ["/robots.txt"]);
});
