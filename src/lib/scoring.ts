// Deterministic deal scoring and market statistics. Runs fully offline.
// Gemini can add a narrative on top, but these numbers are always computed locally
// from the listings in the app, so they can be checked.

import type { Filters, Listing, Seller, Settings, TrustTag } from '../types';
import { avg, hoursSince, isFresh, median } from './format';

export type DealLabel = 'Excellent' | 'Good' | 'Fair' | 'Overpriced';

export interface Scored {
  listing: Listing;
  score: number;
  label: DealLabel;
  rationale: string;
  marketMedian: number;
  sampleSize: number;
  estProfit: number;
  profitIsEstimate: boolean;
  fresh: boolean;
}

export const isUnknownModel = (l: Pick<Listing, 'brand' | 'model'>) => /unknown/i.test(l.model) || /unknown/i.test(l.brand);

export const modelKey = (l: Pick<Listing, 'brand' | 'model'>) =>
  `${l.brand} ${l.model}`.toLowerCase().replace(/\s+/g, ' ').trim();

/** CPU tier + generation, so an old Core i3 Pavilion isn't compared with a new Core i7 one. */
const cpuKey = (l: Listing) => `${(l.cpu.match(/i[3579]|ryzen\s*\d|ultra\s*\d|\bm\d/i)?.[0] ?? 'cpu?').toLowerCase().replace(/\s+/g, '')}|${l.cpuGen ?? '?'}`;
/** Comparable group: same model, CPU tier/gen and RAM/storage; falls back to same model + CPU tier/gen. */
const specKey = (l: Listing) => `${modelKey(l)}|${cpuKey(l)}|${l.ramGb}|${l.storageGb}`;
const compModelKey = (l: Listing) => `${modelKey(l)}|${cpuKey(l)}`;

export interface MarketIndex {
  bySpec: Map<string, number[]>;
  byModel: Map<string, number[]>;
}

export function buildMarketIndex(listings: Listing[]): MarketIndex {
  const bySpec = new Map<string, number[]>();
  const byModel = new Map<string, number[]>();
  for (const l of listings) {
    if (l.condition === 'For Parts' || isUnknownModel(l)) continue;
    const sk = specKey(l);
    const mk = compModelKey(l);
    (bySpec.get(sk) ?? bySpec.set(sk, []).get(sk)!).push(l.priceEtb);
    (byModel.get(mk) ?? byModel.set(mk, []).get(mk)!).push(l.priceEtb);
  }
  return { bySpec, byModel };
}

const TRUST_ADJ: Record<TrustTag, number> = {
  Trusted: 6, 'Regular Seller': 2, 'New Seller': 0, 'Needs Verification': -6, Avoid: -25,
};

export function labelFor(score: number): DealLabel {
  if (score >= 80) return 'Excellent';
  if (score >= 65) return 'Good';
  if (score >= 50) return 'Fair';
  return 'Overpriced';
}

export function confidenceFor(n: number): 'High' | 'Medium' | 'Low' {
  return n >= 8 ? 'High' : n >= 4 ? 'Medium' : 'Low';
}

export function scoreListing(
  l: Listing,
  idx: MarketIndex,
  sellers: Map<string, Seller>,
  transportEtb = 500,
  now = Date.now(),
): Scored {
  const unknown = isUnknownModel(l);
  let comps = unknown ? [] : idx.bySpec.get(specKey(l)) ?? [];
  let basis = 'same model & spec';
  if (!unknown && comps.length < 3) {
    comps = idx.byModel.get(compModelKey(l)) ?? [];
    basis = 'same model & CPU';
  }
  const marketMedian = median(comps);
  const reasons: string[] = [];
  let score = 55;

  if (l.condition === 'For Parts') {
    reasons.push('for-parts unit: not compared with working laptops');
  } else if (comps.length >= 2 && marketMedian > 0) {
    const discount = (marketMedian - l.priceEtb) / marketMedian;
    score += discount * 150;
    if (discount > 0.03) reasons.push(`${Math.round(discount * 100)}% below ${basis} median`);
    else if (discount < -0.03) reasons.push(`${Math.round(-discount * 100)}% above ${basis} median`);
    else reasons.push(`around the ${basis} median`);
  } else if (unknown) {
    reasons.push('model not identified, so price is not compared');
  } else {
    reasons.push('too few comparable listings to judge price');
  }

  if (l.ramGb >= 16) { score += 5; reasons.push(`${l.ramGb}GB RAM`); }
  else if (l.ramGb <= 4) { score -= 6; reasons.push('only 4GB RAM'); }
  if (l.storageType === 'SSD') score += 3; else { score -= 5; reasons.push(l.storageType); }
  if ((l.cpuGen ?? 0) >= 10) { score += 4; reasons.push(`gen ${l.cpuGen} CPU`); }
  else if ((l.cpuGen ?? 99) <= 5) { score -= 5; reasons.push(`old gen ${l.cpuGen} CPU`); }
  if (l.condition === 'For Parts') score -= 30;
  else if (l.condition === 'Used - Fair') score -= 4;
  else if (l.condition === 'Like New' || l.condition === 'New') score += 3;

  const seller = sellers.get(l.sellerId);
  if (seller) {
    score += TRUST_ADJ[seller.trust];
    if (seller.trust === 'Avoid' || seller.trust === 'Needs Verification') reasons.push(`seller: ${seller.trust}`);
    if (seller.trust === 'Trusted') reasons.push('trusted seller');
  }
  const fresh = isFresh(l.postedAt, now);
  if (fresh) score += 3;

  if (l.condition === 'For Parts') score = Math.min(score, 40);
  score = Math.max(0, Math.min(100, Math.round(score)));

  const resale = l.expectedResaleEtb ?? (marketMedian ? marketMedian * 0.98 : l.priceEtb);
  const estProfit = Math.round(resale - l.priceEtb - transportEtb);

  return {
    listing: l,
    score,
    label: labelFor(score),
    rationale: reasons.slice(0, 3).join(' · '),
    marketMedian,
    sampleSize: comps.length,
    estProfit,
    profitIsEstimate: l.expectedResaleEtb == null || (l.aiEstimatedFields ?? []).includes('expectedResaleEtb'),
    fresh,
  };
}

export function scoreAll(listings: Listing[], sellers: Seller[], settings: Settings, now = Date.now()): Scored[] {
  const idx = buildMarketIndex(listings);
  const sm = new Map(sellers.map((s) => [s.id, s]));
  return listings.map((l) => scoreListing(l, idx, sm, settings.transportDefaultEtb, now));
}

/** Listings used for market stats: inside the Addis scope (when on) and not sold or deleted at the source. */
export function inMarket(l: Listing, settings: Settings) {
  if (l.verification?.status === 'link_dead' || l.verification?.status === 'sold') return false;
  return !settings.addisOnly || l.city.toLowerCase().includes('addis');
}

/** Listings shown in the app: in the market scope and, when the fresh window is on, posted within it. */
export function inScope(l: Listing, settings: Settings, now = Date.now()) {
  if (!inMarket(l, settings)) return false;
  const w = settings.freshWindowHours ?? 0;
  return !(w > 0 && hoursSince(l.postedAt, now) > w);
}

const FRESH_HOURS: Record<Filters['freshness'], number> = { any: Infinity, '5h': 5, '12h': 12, '24h': 24, '3d': 72, '7d': 168 };

export function applyFilters(items: Scored[], f: Filters, settings: Settings, now = Date.now()): Scored[] {
  const budget = settings.budgets.find((b) => b.id === f.budgetId);
  const text = f.text.trim().toLowerCase();
  const terms = text ? text.split(/\s+/) : [];
  let out = items.filter(({ listing: l }) => {
    if (!inScope(l, settings, now)) return false;
    if (terms.length) {
      const hay = `${l.title} ${l.brand} ${l.model} ${l.cpu} ${l.subCity ?? ''} ${l.sellerName} ${l.description ?? ''}`.toLowerCase();
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    if (budget && (l.priceEtb < budget.min || l.priceEtb >= budget.max)) return false;
    if (f.minPrice != null && l.priceEtb < f.minPrice) return false;
    if (f.maxPrice != null && l.priceEtb > f.maxPrice) return false;
    if (hoursSince(l.postedAt, now) > FRESH_HOURS[f.freshness]) return false;
    if (f.brands.length && !f.brands.some((b) => b.toLowerCase() === l.brand.toLowerCase())) return false;
    if (f.minRamGb && l.ramGb < f.minRamGb) return false;
    if (f.minStorageGb && l.storageGb < f.minStorageGb) return false;
    if (f.storageType && l.storageType !== f.storageType) return false;
    if (f.minCpuGen && (l.cpuGen ?? 0) < f.minCpuGen) return false;
    if (f.conditions.length && !f.conditions.includes(l.condition)) return false;
    if (f.subCities.length && (!l.subCity || !f.subCities.includes(l.subCity))) return false;
    if (f.platforms.length && !f.platforms.includes(l.platform)) return false;
    if (f.sourceTypes.length && !f.sourceTypes.includes(l.sourceType)) return false;
    if (f.verifiedOnly && l.verification?.status !== 'verified' && l.verification?.status !== 'price_changed') return false;
    return true;
  });
  out = sortScored(out, f.sort);
  return out;
}

export function sortScored(items: Scored[], sort: Filters['sort']): Scored[] {
  const a = [...items];
  switch (sort) {
    case 'priceAsc': return a.sort((x, y) => x.listing.priceEtb - y.listing.priceEtb);
    case 'priceDesc': return a.sort((x, y) => y.listing.priceEtb - x.listing.priceEtb);
    case 'profit': return a.sort((x, y) => y.estProfit - x.estProfit);
    case 'newest': return a.sort((x, y) => +new Date(y.listing.postedAt) - +new Date(x.listing.postedAt));
    default: return a.sort((x, y) => y.score - x.score);
  }
}

/** Groups likely duplicates (same seller + same model/spec, or same spec and price within 3%). */
export function groupDuplicates(items: Scored[]): Array<{ primary: Scored; dupes: Scored[] }> {
  const groups: Array<{ primary: Scored; dupes: Scored[] }> = [];
  for (const it of items) {
    const l = it.listing;
    const g = groups.find(({ primary: { listing: p } }) =>
      specKey(p) === specKey(l) &&
      (p.sellerId === l.sellerId || Math.abs(p.priceEtb - l.priceEtb) / p.priceEtb <= 0.03) &&
      p.condition === l.condition,
    );
    if (g) g.dupes.push(it); else groups.push({ primary: it, dupes: [] });
  }
  return groups;
}

export interface ModelStats {
  key: string; brand: string; model: string;
  min: number; max: number; median: number; avg: number; n: number;
  confidence: 'High' | 'Medium' | 'Low';
  byPlatform: Record<string, number>;
}

export function modelStats(listings: Listing[]): ModelStats[] {
  const map = new Map<string, Listing[]>();
  for (const l of listings) {
    if (l.condition === 'For Parts' || isUnknownModel(l)) continue;
    const k = modelKey(l);
    (map.get(k) ?? map.set(k, []).get(k)!).push(l);
  }
  return [...map.entries()].map(([key, ls]) => {
    const prices = ls.map((l) => l.priceEtb);
    const byP: Record<string, number[]> = {};
    for (const l of ls) (byP[l.platform] ??= []).push(l.priceEtb);
    return {
      key, brand: ls[0].brand, model: ls[0].model,
      min: Math.min(...prices), max: Math.max(...prices), median: median(prices), avg: avg(prices), n: prices.length,
      confidence: confidenceFor(prices.length),
      byPlatform: Object.fromEntries(Object.entries(byP).map(([p, v]) => [p, median(v)])),
    };
  }).sort((a, b) => b.n - a.n);
}

/** Per-platform min / median for listings comparable to `l` (same model). */
export function crossPlatform(l: Listing, all: Listing[]) {
  const comps = isUnknownModel(l) ? [] : all.filter((x) => modelKey(x) === modelKey(l) && x.condition !== 'For Parts');
  const byP: Record<string, number[]> = {};
  for (const c of comps) (byP[c.platform] ??= []).push(c.priceEtb);
  return Object.entries(byP).map(([platform, v]) => ({
    platform, min: Math.min(...v), median: median(v), n: v.length,
  }));
}

/** How much the price fell since the previous price seen for this post (0 if it didn't). */
export function priceDrop(l: Listing): { amount: number; from: number; at?: string } {
  const h = l.priceHistory ?? [];
  if (h.length >= 2) {
    const prev = h[h.length - 2].priceEtb, cur = h[h.length - 1].priceEtb;
    if (cur < prev) return { amount: prev - cur, from: prev, at: h[h.length - 1].at };
  }
  const pp = l.verification?.previousPriceEtb;
  if (pp && pp > l.priceEtb) return { amount: pp - l.priceEtb, from: pp, at: l.verification?.checkedAt };
  return { amount: 0, from: l.priceEtb };
}
