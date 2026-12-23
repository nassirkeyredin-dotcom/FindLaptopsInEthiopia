/**
 * Live listings fetcher.
 *
 * Reads the public web preview of each Telegram channel in scripts/channels.json
 * (https://t.me/s/<username>), keeps posts that look like laptop sale posts, turns each
 * into a Listing with a direct link to the individual post, and writes
 * public/live-listings.json for the app to load.
 *
 * Run:  npx tsx scripts/fetch-telegram.ts [--out public/live-listings.json]
 * Optional: GEMINI_API_KEY in the environment for better field extraction.
 *
 * Nothing here is invented: every listing comes from a post that existed at fetch time.
 * Fields the parser had to guess are listed in aiEstimatedFields.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localParseListing, normalizePostText, splitStruckPrices } from '../src/lib/localParse';
import { aiParseListing } from '../src/lib/gemini';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import type { Listing, SubCity, Verification } from '../src/types';
import { SUB_CITIES, CONDITIONS } from '../src/types';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

export interface ChannelCfg { username: string; name?: string; city?: string; subCity?: SubCity | null; discovered?: boolean }
interface Config { pagesPerChannel?: number; maxAgeDays?: number; channels: ChannelCfg[] }

export interface ReviewPost { id: string; channel: string; sellerName: string; postUrl: string; postedAt: string; text: string; hasPhoto: boolean; city: string; brand: string | null; cpu: string | null; ramGb: number | null; storage: string | null; reason: string }
const SOLD_POST_RE = /\b(sold\s*out|sold)\b|ተሸጧል/i;

export interface RawPost { channel: string; id: number; datetime: string; text: string; photo?: string; forwardedFrom?: string }

export const LAPTOP_RE = /\b(laptop|notebook|thinkpad|elitebook|probook|zbook|latitude|precision|inspiron|vostro|xps|macbook|pavilion|envy|spectre|omen|victus|vivobook|zenbook|rog|tuf|ideapad|yoga|legion|surface|aspire|nitro|predator|chromebook|core\s*i[3579]|ryzen\s*[3579]|ላፕቶፕ)\b/i;
const NOT_LAPTOP_RE = /\b(desktop|all[- ]in[- ]one|monitor only|printer|toner|cartridge|router|ups only|phone case)\b/i;

function decodeEntities(s: string) {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function htmlToText(html: string) {
  return normalizePostText(decodeEntities(
    html
      // Struck-through text is an old price: mark it so the price reader skips it.
      .replace(/<(s|del|strike)\b[^>]*>([\s\S]*?)<\/\1>/gi, '❌$2')
      .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div)>/gi, '\n').replace(/<[^>]+>/g, ''),
  )).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Parses the HTML of a t.me/s/<channel> page into posts. Exported for tests. */
export function parseChannelPage(html: string, channel: string): { posts: RawPost[]; title?: string } {
  const title = html.match(/<meta property="og:title" content="([^"]*)"/)?.[1];
  const chunks = html.split(/(?=<div class="tgme_widget_message_wrap)/);
  const posts: RawPost[] = [];
  for (const c of chunks) {
    const dp = c.match(/data-post="([^"/]+)\/(\d+)"/);
    if (!dp) continue;
    const dt = c.match(/<time[^>]*datetime="([^"]+)"/)?.[1];
    const textHtml = c.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    const photo = c.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/)?.[1];
    const forwardedFrom = c.match(/tgme_widget_message_forwarded_from_name"[^>]*href="https?:\/\/t\.me\/([\w]+)/)?.[1];
    if (!dt) continue;
    posts.push({ channel: dp[1] || channel, id: Number(dp[2]), datetime: new Date(dt).toISOString(), text: htmlToText(textHtml), photo, forwardedFrom });
  }
  return { posts, title: title ? decodeEntities(title) : undefined };
}

export async function fetchPage(username: string, before?: number): Promise<string> {
  const url = `https://t.me/s/${encodeURIComponent(username)}${before ? `?before=${before}` : ''}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; laptop-deal-finder/0.2)', 'Accept-Language': 'en' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

const SOLD_RE = /(\bsold\b|sold\s*out|ተሽጧል|ተሸጧል)/i;
const PRICE_LINE_RE = /(price|ዋጋ|birr|br\.?|etb|ብር)/i;
const AMOUNT_RE = /(?<!\d)(?<!\d[.,])(\d{1,3}(?:[,.]\d{3})+|\d{4,7}|\d{2,3}(?:\.\d)?\s*k)(?![\d]|\s*(?:mah|gb|tb|mhz|ghz|rpm|hz|w\b|mp\b|nits))/gi;

function amountsIn(line: string): number[] {
  return [...line.matchAll(AMOUNT_RE)].map((m) => {
    const raw = m[1].toLowerCase().replace(/\s/g, '');
    return raw.endsWith('k') ? Math.round(parseFloat(raw) * 1000) : Number(raw.replace(/[,.]/g, ''));
  }).filter((n) => n >= 3000 && n <= 1500000);
}

/** Checks the price against the post text: which line it came from and whether the post names other prices. */
export function checkPrice(text: string, price: number, loose: boolean): Pick<Verification, 'priceInPost' | 'priceEvidence' | 'priceMethod' | 'otherPrices' | 'status' | 'notes' | 'struckPrices'> {
  const { clean, struck } = splitStruckPrices(text);
  text = clean;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const priceLines = lines.filter((l) => PRICE_LINE_RE.test(l) && amountsIn(l).length);
  const evidence = lines.find((l) => amountsIn(l).includes(price));
  const all = [...new Set(priceLines.flatMap(amountsIn))];
  const others = all.filter((n) => n !== price);
  const notes: string[] = [];
  let status: Verification['status'] = 'verified';
  const struckNote = struck.length ? [`The seller crossed out an old price (${struck.map((n) => n.toLocaleString()).join(', ')} ETB); the current price is used.`] : [];
  if (SOLD_RE.test(text)) {
    return { struckPrices: struck.length ? struck : undefined, priceInPost: evidence ? price : null, priceEvidence: evidence?.slice(0, 160), priceMethod: loose ? 'loose' : 'labelled', otherPrices: others.slice(0, 5), status: 'sold', notes: ['The seller marked this post as sold.'] };
  }
  notes.push(...struckNote);
  if (!evidence) { status = 'price_unclear'; notes.push('Price not found word-for-word in the post.'); }
  if (loose) { status = 'price_unclear'; notes.push('The post has no "price" label; the amount was picked from the text.'); }
  if (others.length) { status = 'price_unclear'; notes.push(`The post names ${others.length} other price(s), so it may list several items or a discount.`); }
  return { struckPrices: struck.length ? struck : undefined, priceInPost: evidence ? price : null, priceEvidence: evidence?.slice(0, 160), priceMethod: loose ? 'loose' : 'labelled', otherPrices: others.slice(0, 5), status, notes };
}

/** Fallback price finder for shop posts that write just "38,500" or "Price 38.5k". */
function findLoosePrice(text: string): number | undefined {
  text = splitStruckPrices(text).clean;
  const cands = [...text.matchAll(/(?<![\d.])(\d{2,3}[,.]\d{3}|\d{2,3}(?:\.\d)?\s*k)(?![\d]|\s*(?:mah|gb|tb|mhz|ghz|rpm|hz|w\b))/gi)]
    .map((m) => {
      const raw = m[1].toLowerCase().replace(/\s/g, '');
      return raw.endsWith('k') ? Math.round(parseFloat(raw) * 1000) : Number(raw.replace(/[,.]/g, ''));
    })
    .filter((n) => n >= 8000 && n <= 1500000);
  return cands[0];
}

export function postToListing(p: RawPost, cfg: ChannelCfg, channelTitle: string, fetchedAt: string): Listing | null {
  if (!p.text || !LAPTOP_RE.test(p.text) || NOT_LAPTOP_RE.test(p.text)) return null;
  const parsed = localParseListing(p.text);
  const f = parsed.fields;
  const est = new Set(parsed.estimated);
  let price = f.priceEtb;
  if (!price) {
    price = findLoosePrice(p.text);
    if (price) est.add('priceEtb');
  }
  if (!price) return null; // "price: ask" posts can't be scored; counted as skipped by the caller
  let subCity = f.subCity ?? null;
  if (!subCity && cfg.subCity) { subCity = cfg.subCity; est.add('subCity'); }
  const pc = checkPrice(p.text, price, est.has('priceEtb'));
  const verification: Verification = { ...pc, checkedAt: fetchedAt, linkOk: true };
  const firstLine = p.text.split('\n').map((s) => s.trim()).find((s) => s.length > 3) ?? '';
  return {
    id: `tg-${p.channel}-${p.id}`,
    title: (f.title && f.brand !== 'Unknown' ? f.title : firstLine).slice(0, 120) || `Telegram post ${p.id}`,
    brand: f.brand ?? 'Unknown',
    model: f.model ?? 'Unknown model',
    cpu: f.cpu ?? 'Unknown CPU',
    cpuGen: f.cpuGen,
    ramGb: f.ramGb ?? 8,
    storageGb: f.storageGb ?? 256,
    storageType: f.storageType ?? 'SSD',
    condition: f.condition ?? 'Used - Good',
    priceEtb: price,
    city: cfg.city ?? 'Addis Ababa',
    subCity,
    platform: 'Telegram',
    sourceType: 'LIVE_VERIFIED',
    sellerId: `tg-${p.channel}`,
    sellerName: cfg.name || channelTitle || `@${p.channel}`,
    postUrl: `https://t.me/${p.channel}/${p.id}`,
    imageUrl: p.photo ?? null,
    description: p.text.slice(0, 1500),
    postedAt: p.datetime,
    addedAt: fetchedAt,
    lastChecked: fetchedAt,
    aiEstimatedFields: [...est],
    verification,
  };
}

/** Re-opens one post (embed view) to confirm it still exists and re-reads its price. */
async function recheckPost(l: Listing, fetchedAt: string): Promise<Listing> {
  const m = l.postUrl?.match(/t\.me\/([^/]+)\/(\d+)/);
  if (!m) return l;
  try {
    const res = await fetch(`https://t.me/${m[1]}/${m[2]}?embed=1&mode=tme`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; laptop-deal-finder/0.3)' } });
    const html = await res.text();
    const textHtml = html.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    if (!res.ok || !textHtml || /tgme_widget_message_error/.test(html)) {
      return { ...l, verification: { ...(l.verification ?? { priceInPost: null }), status: 'link_dead', linkOk: false, checkedAt: fetchedAt, notes: ['The post is gone or no longer public. It was probably sold or deleted.'] } as Verification };
    }
    const text = htmlToText(textHtml);
    const parsed = localParseListing(text);
    const f = parsed.fields;
    const now = f.priceEtb ?? findLoosePrice(text);
    // Re-read the specs too, so older posts pick up parser fixes instead of keeping a stale guess.
    const specs: Partial<Listing> = {
      ...(f.brand && f.brand !== 'Unknown' ? { brand: f.brand, title: (f.title ?? l.title).slice(0, 120) } : {}),
      ...(f.model && f.model !== 'Unknown model' ? { model: f.model } : {}),
      ...(f.cpu && f.cpu !== 'Unknown CPU' ? { cpu: f.cpu, cpuGen: f.cpuGen } : {}),
      ...(f.ramGb ? { ramGb: f.ramGb } : {}),
      ...(f.storageGb ? { storageGb: f.storageGb, storageType: f.storageType ?? l.storageType } : {}),
      description: text.slice(0, 1500),
      aiEstimatedFields: [...new Set([...parsed.estimated.filter((k) => k !== 'subCity' && k !== 'priceEtb'), ...(l.aiEstimatedFields ?? []).filter((k) => k === 'subCity' || k === 'priceEtb')])],
    };
    const pc = checkPrice(text, now ?? l.priceEtb, !f.priceEtb);
    const changed = now != null && now !== l.priceEtb && !(pc.struckPrices ?? []).includes(l.priceEtb);
    const corrected = now != null && now !== l.priceEtb && !changed;
    return {
      ...l,
      ...specs,
      priceEtb: now ?? l.priceEtb,
      lastChecked: fetchedAt,
      ...(corrected ? { priceHistory: [{ at: l.addedAt, priceEtb: now! }] } : {}),
      ...(changed ? { priceHistory: [...(l.priceHistory ?? [{ at: l.addedAt, priceEtb: l.priceEtb }]), { at: fetchedAt, priceEtb: now! }].slice(-20) } : {}),
      verification: {
        ...pc, checkedAt: fetchedAt, linkOk: true,
        ...(changed ? { status: 'price_changed', previousPriceEtb: l.priceEtb, notes: [...(pc.notes ?? []), `Price changed from ${l.priceEtb.toLocaleString()} to ${now!.toLocaleString()} ETB.`] } : {}),
      },
    };
  } catch (e) {
    return { ...l, verification: { ...(l.verification ?? { priceInPost: null, linkOk: false }), status: 'unchecked', checkedAt: fetchedAt, notes: [`Re-check failed: ${(e as Error).message}`] } as Verification };
  }
}

/** Downloads post photos as small local WebP files so the app doesn't depend on Telegram's expiring image links. */
async function cacheImages(listings: Listing[], outDir: string, limit: number): Promise<number> {
  let sharp: typeof import('sharp').default | null = null;
  try { sharp = (await import('sharp')).default; } catch { console.warn('sharp not installed; keeping remote image URLs'); return 0; }
  const imgDir = resolve(outDir, 'img');
  if (!existsSync(imgDir)) mkdirSync(imgDir, { recursive: true });
  const keep = new Set<string>();
  let n = 0;
  for (const l of listings.slice(0, limit)) {
    const src = l.imageSourceUrl || (l.imageUrl && /^https?:/.test(l.imageUrl) ? l.imageUrl : null);
    if (!src) continue;
    const file = `${l.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.webp`;
    keep.add(file);
    const path = resolve(imgDir, file);
    try {
      if (!existsSync(path)) {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        await sharp(buf).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 68 }).toFile(path);
      }
      l.imageSourceUrl = src;
      l.imageUrl = `./img/${file}`;
      n++;
    } catch (e) {
      keep.delete(file);
      console.warn(`image ${l.id}: ${(e as Error).message}`);
    }
  }
  for (const f of readdirSync(imgDir)) if (!keep.has(f)) unlinkSync(resolve(imgDir, f));
  return n;
}

async function refineWithGemini(l: Listing, apiKey: string): Promise<Listing> {
  const ai = await aiParseListing({ ...DEFAULT_SETTINGS, geminiApiKey: apiKey }, l.description ?? '');
  if (!ai) return l;
  const est = new Set(ai.estimatedFields ?? []);
  return {
    ...l,
    title: ai.title || l.title,
    brand: ai.brand || l.brand,
    model: ai.model || l.model,
    cpu: ai.cpu || l.cpu,
    cpuGen: ai.cpuGen ?? l.cpuGen,
    ramGb: ai.ramGb ?? l.ramGb,
    storageGb: ai.storageGb ?? l.storageGb,
    storageType: (['SSD', 'HDD', 'eMMC'].includes(ai.storageType) ? ai.storageType : l.storageType) as Listing['storageType'],
    condition: (CONDITIONS as string[]).includes(ai.condition) ? (ai.condition as Listing['condition']) : l.condition,
    priceEtb: l.priceEtb, // keep the price read from the text; Gemini is only a second opinion
    verification: l.verification && ai.priceEtb && ai.priceEtb !== l.priceEtb
      ? { ...l.verification, status: 'price_unclear', notes: [...(l.verification.notes ?? []), `Gemini read the price as ${ai.priceEtb.toLocaleString()} ETB.`] }
      : l.verification,
    subCity: (SUB_CITIES as readonly string[]).includes(ai.subCity) ? (ai.subCity as SubCity) : l.subCity,
    aiEstimatedFields: [...est],
  };
}

async function main() {
  const outArg = process.argv.indexOf('--out');
  const out = resolve(root, outArg > -1 ? process.argv[outArg + 1] : 'public/live-listings.json');
  const cfg: Config = JSON.parse(readFileSync(resolve(here, 'channels.json'), 'utf8'));
  const pages = cfg.pagesPerChannel ?? 3;
  const cutoff = Date.now() - (cfg.maxAgeDays ?? 10) * 86400_000;
  const fetchedAt = new Date().toISOString();
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
  // Laptop posts with no readable price ("price: ask" etc.). They can't be scored, so they go to a review queue.
  const review: ReviewPost[] = [];
  const sources: { channel: string; ok: boolean; posts: number; listings: number; skippedNoPrice?: number; error?: string; discovered?: boolean }[] = [];
  const listings: Listing[] = [];

  // Shops found by the daily discovery job (scripts/discover-channels.ts) are read too.
  try {
    const disc = JSON.parse(readFileSync(resolve(here, 'discovered-channels.json'), 'utf8')) as { added?: ChannelCfg[] };
    const known = new Set(cfg.channels.map((c) => c.username.toLowerCase()));
    for (const c of disc.added ?? []) if (!known.has(c.username.toLowerCase())) cfg.channels.push({ ...c, discovered: true });
  } catch { /* no discovered shops yet */ }

  for (const ch of cfg.channels) {
    try {
      let before: number | undefined;
      let title = ch.name ?? '';
      const posts: RawPost[] = [];
      for (let i = 0; i < pages; i++) {
        const page = parseChannelPage(await fetchPage(ch.username, before), ch.username);
        title ||= page.title ?? '';
        if (!page.posts.length) break;
        posts.push(...page.posts);
        const minId = Math.min(...page.posts.map((p) => p.id));
        const oldest = Math.min(...page.posts.map((p) => +new Date(p.datetime)));
        if (oldest < cutoff || minId <= 1) break;
        before = minId;
        await new Promise((r) => setTimeout(r, 800));
      }
      // A post forwarded from another shop we already read is the same offer: keep only the original.
      const readSet = new Set(cfg.channels.map((c) => c.username.toLowerCase()));
      const fresh = posts.filter((p) => +new Date(p.datetime) >= cutoff && !(p.forwardedFrom && p.forwardedFrom.toLowerCase() !== ch.username.toLowerCase() && readSet.has(p.forwardedFrom.toLowerCase())));
      const ls = fresh.map((p) => postToListing(p, ch, title, fetchedAt)).filter((x): x is Listing => !!x);
      const laptopPosts = fresh.filter((p) => LAPTOP_RE.test(p.text) && !NOT_LAPTOP_RE.test(p.text)).length;
      const listed = new Set(ls.map((l) => l.postUrl));
      for (const p of fresh) {
        const url = `https://t.me/${p.channel}/${p.id}`;
        if (listed.has(url) || !LAPTOP_RE.test(p.text) || NOT_LAPTOP_RE.test(p.text) || SOLD_POST_RE.test(p.text)) continue;
        const f = localParseListing(p.text);
        review.push({
          id: `tg-${p.channel}-${p.id}`, channel: p.channel, sellerName: ch.name || title || `@${p.channel}`, postUrl: url, postedAt: p.datetime,
          text: p.text.slice(0, 400), hasPhoto: !!p.photo, city: ch.city ?? 'Addis Ababa',
          brand: f.fields.brand && f.fields.brand !== 'Unknown' ? f.fields.brand : null,
          cpu: f.fields.cpu && f.fields.cpu !== 'Unknown CPU' ? f.fields.cpu : null,
          ramGb: f.estimated.includes('ramGb') ? null : f.fields.ramGb ?? null,
          storage: f.estimated.includes('storageGb') ? null : `${(f.fields.storageGb ?? 0) >= 1000 ? (f.fields.storageGb ?? 0) / 1000 + 'TB' : f.fields.storageGb + 'GB'} ${f.fields.storageType ?? ''}`.trim(),
          reason: 'No price in the post',
        });
      }
      listings.push(...ls);
      sources.push({ channel: ch.username, ok: true, posts: fresh.length, listings: ls.length, skippedNoPrice: laptopPosts - ls.length, ...(ch.discovered ? { discovered: true } : {}) });
      console.log(`@${ch.username}: ${fresh.length} posts in window, ${ls.length} laptop listings, ${laptopPosts - ls.length} laptop posts without a price skipped`);
    } catch (e) {
      sources.push({ channel: ch.username, ok: false, posts: 0, listings: 0, error: (e as Error).message });
      console.error(`@${ch.username}: ${(e as Error).message}`);
    }
  }

  let final = listings;
  if (apiKey) {
    final = [];
    for (const l of listings.slice(0, 80)) {
      try { final.push(await refineWithGemini(l, apiKey)); } catch { final.push(l); }
    }
    final.push(...listings.slice(80));
  }

  // Re-check listings from the previous run that are no longer on the channel's first pages.
  const prevPath = out;
  // Carry price history and first-seen time forward from the previous run.
  if (existsSync(prevPath)) {
    try {
      const prevById = new Map<string, Listing>((JSON.parse(readFileSync(prevPath, 'utf8')).listings ?? []).map((l: Listing) => [l.id, l]));
      let drops = 0;
      final = final.map((l) => {
        const p = prevById.get(l.id);
        if (!p) return { ...l, priceHistory: [{ at: fetchedAt, priceEtb: l.priceEtb }] };
        let hist = [...(p.priceHistory ?? [{ at: p.addedAt, priceEtb: p.priceEtb }])];
        // If the old reading was a price the seller had crossed out, it was our misreading: reset, don't log a drop.
        if (l.verification?.struckPrices?.includes(hist[hist.length - 1].priceEtb)) {
          hist = [{ at: p.addedAt, priceEtb: l.priceEtb }];
        }
        if (hist[hist.length - 1].priceEtb !== l.priceEtb) {
          if (l.priceEtb < hist[hist.length - 1].priceEtb) drops++;
          hist.push({ at: fetchedAt, priceEtb: l.priceEtb });
        }
        return { ...l, addedAt: p.addedAt, priceHistory: hist.slice(-20) };
      });
      console.log(`Price drops since last run: ${drops}`);
    } catch (e) {
      console.warn(`Could not carry price history: ${(e as Error).message}`);
    }
  }
  if (existsSync(prevPath)) {
    try {
      const prev: Listing[] = JSON.parse(readFileSync(prevPath, 'utf8')).listings ?? [];
      const current = new Set(final.map((l) => l.id));
      const cutoff60 = Date.now() - 60 * 86400_000;
      const old = prev.filter((l) => !current.has(l.id) && l.postUrl && +new Date(l.postedAt) >= cutoff60 && l.verification?.status !== 'link_dead').slice(0, 120);
      let dead = 0;
      for (const l of old) {
        const r = await recheckPost(l, fetchedAt);
        if (r.verification?.status === 'link_dead') dead++;
        final.push(r);
        await new Promise((res) => setTimeout(res, 300));
      }
      if (old.length) console.log(`Re-checked ${old.length} older posts: ${dead} gone`);
      // Posts we couldn't re-open (gone or skipped) still get their specs re-read from the saved text.
      final = final.map((l) => {
        if (l.lastChecked === fetchedAt || !l.description) return l;
        const r = localParseListing(l.description);
        const f = r.fields;
        const est = (l.aiEstimatedFields ?? []).filter((k) => !['ramGb', 'storageGb', 'storageType'].includes(k) || r.estimated.includes(k));
        return { ...l, aiEstimatedFields: est, ...(f.ramGb ? { ramGb: f.ramGb } : {}), ...(f.storageGb ? { storageGb: f.storageGb, storageType: f.storageType ?? l.storageType } : {}) };
      });
    } catch (e) {
      console.warn(`Could not read previous listings: ${(e as Error).message}`);
    }
  }

  // De-duplicate identical ids (albums can repeat) and sort newest first.
  const seen = new Set<string>();
  final = final.filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)))
    .sort((a, b) => +new Date(b.postedAt) - +new Date(a.postedAt));

  if (!existsSync(dirname(out))) mkdirSync(dirname(out), { recursive: true });
  const imgs = await cacheImages(final.filter((l) => l.verification?.status !== 'link_dead'), dirname(out), 190);
  console.log(`Cached ${imgs} photos`);
  const summary = final.reduce<Record<string, number>>((a, l) => { const k = l.verification?.status ?? 'unchecked'; a[k] = (a[k] ?? 0) + 1; return a; }, {});
  writeFileSync(out, JSON.stringify({
    generatedAt: fetchedAt,
    method: 'Public Telegram channel web previews (t.me/s/…)',
    parser: apiKey ? 'gemini+local' : 'local',
    sources,
    verification: summary,
    listings: final,
    review: review.sort((a, b) => +new Date(b.postedAt) - +new Date(a.postedAt)).slice(0, 150),
  }, null, 1));
  console.log(`Wrote ${final.length} listings to ${out}`);
  if (sources.every((s) => !s.ok)) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
