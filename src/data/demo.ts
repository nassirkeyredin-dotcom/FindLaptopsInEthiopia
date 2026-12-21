// DEMO data. Every record here is illustrative sample data, tagged sourceType = 'DEMO'.
// Seller names are fictional, prices are rough guesses for the Addis Ababa used market
// (not quotes), and no record has a post URL, because we will not invent links to posts
// that don't exist. Use "Update Link" on a real listing to attach its actual post URL.

import type { Condition, Listing, Platform, Seller, SubCity, TrustTag } from '../types';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const DEMO_SELLERS: Array<{ name: string; platform: Platform; trust: TrustTag; subCity: SubCity }> = [
  { name: 'Demo Seller A (Bole shop)', platform: 'Jiji', trust: 'Trusted', subCity: 'Bole' },
  { name: 'Demo Seller B (Telegram channel)', platform: 'Telegram', trust: 'Regular Seller', subCity: 'Megenagna' },
  { name: 'Demo Seller C (Piazza stall)', platform: 'Facebook', trust: 'Regular Seller', subCity: 'Piazza' },
  { name: 'Demo Seller D (Merkato)', platform: 'Telegram', trust: 'Needs Verification', subCity: 'Merkato' },
  { name: 'Demo Seller E (Mexico)', platform: 'Jiji', trust: 'New Seller', subCity: 'Mexico' },
  { name: 'Demo Seller F (CMC)', platform: 'Instagram', trust: 'Trusted', subCity: 'CMC' },
  { name: 'Demo Seller G (Sarbet)', platform: 'Facebook', trust: 'New Seller', subCity: 'Sarbet' },
  { name: 'Demo Seller H (Kazanchis)', platform: 'Telegram', trust: 'Avoid', subCity: 'Kazanchis' },
  { name: 'Demo Seller I (Ayat)', platform: 'TikTok', trust: 'Regular Seller', subCity: 'Ayat' },
  { name: 'Demo Seller J (Gerji)', platform: 'Jiji', trust: 'Needs Verification', subCity: 'Gerji' },
];

interface Template {
  brand: string; model: string; cpu: string; gen: number; ram: number; storage: number;
  st: 'SSD' | 'HDD'; gpu?: string; screen: number; base: number; resale: number;
}

// base = illustrative typical asking price in ETB for a used unit in good condition.
const TEMPLATES: Template[] = [
  { brand: 'Lenovo', model: 'ThinkPad T480', cpu: 'Core i5-8350U', gen: 8, ram: 8, storage: 256, st: 'SSD', screen: 14, base: 27000, resale: 30000 },
  { brand: 'Lenovo', model: 'ThinkPad T480', cpu: 'Core i5-8350U', gen: 8, ram: 16, storage: 512, st: 'SSD', screen: 14, base: 31500, resale: 34500 },
  { brand: 'Lenovo', model: 'ThinkPad X270', cpu: 'Core i5-7300U', gen: 7, ram: 8, storage: 256, st: 'SSD', screen: 12.5, base: 19500, resale: 22000 },
  { brand: 'Lenovo', model: 'ThinkPad T14 Gen 1', cpu: 'Core i5-10310U', gen: 10, ram: 16, storage: 512, st: 'SSD', screen: 14, base: 40000, resale: 44000 },
  { brand: 'HP', model: 'EliteBook 840 G5', cpu: 'Core i5-8250U', gen: 8, ram: 8, storage: 256, st: 'SSD', screen: 14, base: 25500, resale: 28500 },
  { brand: 'HP', model: 'EliteBook 840 G3', cpu: 'Core i5-6300U', gen: 6, ram: 8, storage: 256, st: 'SSD', screen: 14, base: 17500, resale: 19500 },
  { brand: 'HP', model: 'ProBook 450 G7', cpu: 'Core i5-10210U', gen: 10, ram: 8, storage: 512, st: 'SSD', screen: 15.6, base: 33000, resale: 36000 },
  { brand: 'HP', model: 'Pavilion 15', cpu: 'Core i3-1115G4', gen: 11, ram: 8, storage: 256, st: 'SSD', screen: 15.6, base: 29000, resale: 31000 },
  { brand: 'Dell', model: 'Latitude 5490', cpu: 'Core i5-8350U', gen: 8, ram: 8, storage: 256, st: 'SSD', screen: 14, base: 24500, resale: 27500 },
  { brand: 'Dell', model: 'Latitude 7490', cpu: 'Core i7-8650U', gen: 8, ram: 16, storage: 512, st: 'SSD', screen: 14, base: 33500, resale: 37000 },
  { brand: 'Dell', model: 'Latitude E7470', cpu: 'Core i5-6300U', gen: 6, ram: 8, storage: 256, st: 'SSD', screen: 14, base: 16500, resale: 18500 },
  { brand: 'Dell', model: 'Inspiron 3511', cpu: 'Core i5-1135G7', gen: 11, ram: 8, storage: 512, st: 'SSD', screen: 15.6, base: 36000, resale: 38500 },
  { brand: 'Acer', model: 'Aspire 5', cpu: 'Core i5-1135G7', gen: 11, ram: 8, storage: 512, st: 'SSD', screen: 15.6, base: 35000, resale: 37500 },
  { brand: 'Asus', model: 'VivoBook 15', cpu: 'Core i3-10110U', gen: 10, ram: 4, storage: 1000, st: 'HDD', screen: 15.6, base: 21000, resale: 23000 },
  { brand: 'Asus', model: 'TUF Gaming F15', cpu: 'Core i5-10300H', gen: 10, ram: 8, storage: 512, st: 'SSD', gpu: 'GTX 1650', screen: 15.6, base: 44000, resale: 48000 },
  { brand: 'Apple', model: 'MacBook Air 2017', cpu: 'Core i5-5350U', gen: 5, ram: 8, storage: 128, st: 'SSD', screen: 13.3, base: 23000, resale: 26000 },
  { brand: 'Toshiba', model: 'Satellite C55', cpu: 'Core i3-4005U', gen: 4, ram: 4, storage: 500, st: 'HDD', screen: 15.6, base: 12500, resale: 14000 },
];

const CONDITION_FACTOR: Record<Condition, number> = {
  New: 1.15, 'Like New': 1.05, 'Used - Good': 1, 'Used - Fair': 0.88, 'For Parts': 0.5,
};

export function demoSellers(): Seller[] {
  return DEMO_SELLERS.map((s, i) => ({
    id: `demo-seller-${i + 1}`,
    name: s.name,
    platform: s.platform,
    trust: s.trust,
    notes: 'DEMO seller profile. Fictional, for trying out the app.',
    history: [{ date: new Date().toISOString(), text: 'Created as DEMO data.' }],
  }));
}

/** Builds DEMO listings with timestamps relative to `now`, so the freshness filters have something to show. */
export function demoListings(now = Date.now(), count = 42, seed = 20261221): Listing[] {
  const r = rng(seed);
  const out: Listing[] = [];
  const conditions: Condition[] = ['Like New', 'Used - Good', 'Used - Good', 'Used - Good', 'Used - Fair', 'New', 'For Parts'];
  for (let i = 0; i < count; i++) {
    const t = TEMPLATES[Math.floor(r() * TEMPLATES.length)];
    const si = Math.floor(r() * DEMO_SELLERS.length);
    const seller = DEMO_SELLERS[si];
    const cond = i % 13 === 12 ? 'For Parts' : conditions[Math.floor(r() * (conditions.length - 1))];
    // Spread prices: most within +-12%, a few deliberately under-priced so deal scoring has signal.
    const spread = i % 7 === 3 ? 0.78 + r() * 0.08 : 0.9 + r() * 0.24;
    const price = Math.round((t.base * CONDITION_FACTOR[cond] * spread) / 500) * 500;
    // ~1/4 posted in the last 5 hours, the rest across 14 days.
    const hoursAgo = i % 4 === 0 ? r() * 4.8 : 5 + r() * 24 * 14;
    const posted = new Date(now - hoursAgo * 3600_000).toISOString();
    const subCity = r() < 0.75 ? seller.subCity : (['Bole', 'Megenagna', 'Piazza', 'Merkato', 'Mexico', 'CMC', 'Sarbet', 'Kazanchis', 'Ayat', 'Gerji'] as SubCity[])[Math.floor(r() * 10)];
    out.push({
      id: `demo-${i + 1}`,
      title: `${t.brand} ${t.model} ${t.cpu} ${t.ram}GB/${t.storage >= 1000 ? '1TB' : t.storage + 'GB'} ${t.st}`,
      brand: t.brand,
      model: t.model,
      cpu: t.cpu,
      cpuGen: t.gen,
      ramGb: t.ram,
      storageGb: t.storage,
      storageType: t.st,
      gpu: t.gpu,
      screenIn: t.screen,
      condition: cond,
      priceEtb: price,
      city: 'Addis Ababa',
      subCity,
      platform: seller.platform,
      sourceType: 'DEMO',
      sellerId: `demo-seller-${si + 1}`,
      sellerName: seller.name,
      postUrl: null,
      imageUrl: null,
      description: 'DEMO listing: illustrative only, not a real post.',
      postedAt: posted,
      addedAt: posted,
      expectedResaleEtb: Math.round((t.resale * CONDITION_FACTOR[cond]) / 500) * 500,
      aiEstimatedFields: ['expectedResaleEtb'],
    });
  }
  // A couple of outside-Addis demo records so the "Addis Ababa only" toggle is visible.
  out.push({
    ...out[1], id: 'demo-outside-1', city: 'Adama', subCity: null, title: out[1].title + ' (Adama)',
  });
  out.push({
    ...out[2], id: 'demo-outside-2', city: 'Bahir Dar', subCity: null, title: out[2].title + ' (Bahir Dar)',
  });
  return out;
}
