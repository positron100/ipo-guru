import { test } from "node:test";
import assert from "node:assert/strict";
import { featuredIpos, searchIpos, toSearchItem, type SearchItem } from "./search.ts";
import type { Ipo } from "./types.ts";

const makeIpo = (overrides: Partial<Ipo> = {}): Ipo => ({
  slug: "acme-tech",
  name: "Acme Tech",
  board: "MAINBOARD",
  status: "open",
  priceBand: { min: 95, max: 100 },
  issueSizeCr: 500,
  freshIssueCr: 300,
  offerForSale: null,
  lotSize: 150,
  listingExchange: "NSE, BSE",
  dates: {
    open: "2026-12-01",
    close: "2026-12-03",
    allotment: null,
    refund: null,
    demat: null,
    listing: null,
  },
  gmp: { value: 25, providerPct: 25, updatedAt: null },
  listing: { issuePrice: null, listingPrice: null, gainPct: null },
  subscriptionTotalX: null,
  ...overrides,
});

test("toSearchItem preserves null GMP and computes gmpPct via deriveIpo", () => {
  const withGmp = toSearchItem(makeIpo());
  assert.equal(withGmp.gmp, 25);
  assert.equal(withGmp.gmpPct, 25);

  const withoutGmp = toSearchItem(makeIpo({ gmp: null }));
  assert.equal(withoutGmp.gmp, null);
  assert.equal(withoutGmp.gmpPct, null);
});

const SAMPLE: SearchItem[] = [
  { slug: "tata-technologies", name: "Tata Technologies", status: "listed", board: "MAINBOARD", gmp: 350, gmpPct: 70 },
  { slug: "tata-motors-finance", name: "Tata Motors Finance", status: "upcoming", board: "MAINBOARD", gmp: null, gmpPct: null },
  { slug: "nova-tata-energy", name: "Nova Tata Energy", status: "open", board: "SME", gmp: 12, gmpPct: 10 },
  { slug: "alpha-tata", name: "Alpha Tata", status: "closed", board: "MAINBOARD", gmp: 5, gmpPct: 4 },
  { slug: "tata", name: "Tata", status: "listed", board: "MAINBOARD", gmp: 0, gmpPct: 0 },
];

test("searchIpos returns [] for empty or whitespace queries", () => {
  assert.deepEqual(searchIpos(SAMPLE, ""), []);
  assert.deepEqual(searchIpos(SAMPLE, "   \t  "), []);
});

test("searchIpos ranks exact > prefix > word-start > substring > multi-word", () => {
  const results = searchIpos(SAMPLE, "tata");
  assert.deepEqual(
    results.map((r) => r.slug),
    ["tata", "tata-motors-finance", "tata-technologies", "nova-tata-energy", "alpha-tata"],
  );
});

test("searchIpos handles case-insensitivity, extra spaces, and multi-word tokens", () => {
  const results = searchIpos(SAMPLE, "  TATA   tech ");
  assert.deepEqual(results.map((r) => r.slug), ["tata-technologies"]);
});

test("searchIpos returns [] when nothing matches and respects limit", () => {
  assert.deepEqual(searchIpos(SAMPLE, "zzzznotanipo"), []);
  assert.equal(searchIpos(SAMPLE, "tata", 2).length, 2);
});

test("featuredIpos returns only open and upcoming items in priority order", () => {
  const featured = featuredIpos(SAMPLE, 4);
  assert.deepEqual(
    featured.map((r) => r.slug),
    ["nova-tata-energy", "tata-motors-finance"],
  );
});
