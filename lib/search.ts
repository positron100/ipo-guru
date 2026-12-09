import { deriveIpo } from "./gmp.ts";
import type { Board, Ipo, IpoStatus } from "./types.ts";

export interface SearchItem {
  slug: string;
  name: string;
  status: IpoStatus;
  board: Board | null;
  gmp: number | null;
  gmpPct: number | null;
}

const STATUS_PRIORITY: Record<IpoStatus, number> = {
  open: 0,
  upcoming: 1,
  closed: 2,
  listed: 3,
};

const normalize = (value: string): string =>
  value.trim().toLowerCase().replace(/\s+/g, " ");

export function toSearchItem(ipo: Ipo): SearchItem {
  return {
    slug: ipo.slug,
    name: ipo.name,
    status: ipo.status,
    board: ipo.board,
    gmp: ipo.gmp?.value ?? null,
    gmpPct: deriveIpo(ipo).estGainPct,
  };
}

function matchTier(item: SearchItem, q: string, tokens: string[]): number {
  const name = normalize(item.name);
  const slugWords = normalize(item.slug.replace(/-/g, " "));

  if (name === q) return 0;
  if (name.startsWith(q)) return 1;

  const words = name.split(" ");
  if (words.some((w) => w.startsWith(q))) return 2;

  if (name.includes(q) || slugWords.includes(q)) return 3;

  if (tokens.length > 1 && tokens.every((t) => name.includes(t) || slugWords.includes(t))) {
    return 4;
  }

  return -1;
}

export function searchIpos(
  items: readonly SearchItem[],
  query: string,
  limit = 8,
): SearchItem[] {
  const q = normalize(query);
  if (!q || limit <= 0) return [];

  const tokens = q.split(" ");
  const ranked: { item: SearchItem; tier: number }[] = [];

  for (const item of items) {
    const tier = matchTier(item, q, tokens);
    if (tier !== -1) ranked.push({ item, tier });
  }

  ranked.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    const statusDiff = STATUS_PRIORITY[a.item.status] - STATUS_PRIORITY[b.item.status];
    if (statusDiff !== 0) return statusDiff;
    return a.item.name.localeCompare(b.item.name);
  });

  return ranked.slice(0, limit).map((r) => r.item);
}

export function featuredIpos(items: readonly SearchItem[], limit = 4): SearchItem[] {
  if (limit <= 0) return [];
  return items
    .filter((item) => item.status === "open" || item.status === "upcoming")
    .sort((a, b) => {
      const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (statusDiff !== 0) return statusDiff;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}
