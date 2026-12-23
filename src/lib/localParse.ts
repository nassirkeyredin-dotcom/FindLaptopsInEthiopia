// Deterministic, offline fallbacks for the AI features.
// They use simple pattern matching, so they are less clever than Gemini but always available.

import type { Condition, Filters, Listing, Platform, StorageType, SubCity } from '../types';
import { SUB_CITIES } from '../types';

export const KNOWN_BRANDS = ['Lenovo', 'HP', 'Dell', 'Acer', 'Asus', 'Apple', 'Toshiba', 'Microsoft', 'MSI', 'Samsung', 'Huawei'];
const BRAND_ALIASES: Record<string, string> = {
  thinkpad: 'Lenovo', ideapad: 'Lenovo', elitebook: 'HP', probook: 'HP', pavilion: 'HP', envy: 'HP',
  latitude: 'Dell', inspiron: 'Dell', xps: 'Dell', vostro: 'Dell', macbook: 'Apple', mac: 'Apple',
  vivobook: 'Asus', zenbook: 'Asus', aspire: 'Acer', surface: 'Microsoft',
};

export interface ParsedListing {
  fields: Partial<Listing>;
  estimated: string[]; // field names that were guessed rather than read
  warnings: string[];
}

function findBrand(t: string): string | undefined {
  const lower = t.toLowerCase();
  for (const b of KNOWN_BRANDS) if (new RegExp(`\\b${b.toLowerCase()}\\b`).test(lower)) return b;
  for (const [alias, b] of Object.entries(BRAND_ALIASES)) if (new RegExp(`\\b${alias}\\b`).test(lower)) return b;
  return undefined;
}

/**
 * Shop posts often use decorative text: 𝐁𝐨𝐥𝐝 letters, keycap digits (2️⃣5️⃣), 🔤 as a thousands
 * separator ("4️⃣4️⃣🔤0️⃣0️⃣0️⃣" = 44,000). Turn that into plain text before reading it.
 */
export function normalizePostText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\u00a0/g, ' ')
    .replace(/([0-9])\uFE0F?\u20E3/g, '$1')
    .replace(/(\d)\s*🔤\s*(?=\d{3}\b)/gu, '$1,')
    .replace(/(\d),\s+(\d{3})\b/g, '$1,$2')
    .replace(/➖/g, '-');
}

/** Parses an ETB amount like "28,500 birr", "28.5k", "ብር 28000", "price: 28000". */
const AMOUNT = String.raw`(\d{1,3}(?:[,.\s]\d{3})+|\d{4,7}|\d{1,3}(?:\.\d)?\s*k)`;
const STRUCK_RE = new RegExp(String.raw`[❌✖✗]\uFE0F?\s*(?:(?:price|ዋጋ|birr|br\.?|etb|ብር)[\s.:\-=]*)?` + AMOUNT + String.raw`(?:\s*(?:birr|br\.?|etb|ብር))?`, 'gi');
const toNum = (raw: string) => {
  const r = raw.replace(/[,\s]/g, '').toLowerCase();
  const n = r.endsWith('k') ? parseFloat(r) * 1000 : parseInt(r.replace(/\./g, ''), 10);
  return Math.round(n);
};

/**
 * Some shops show a discount as "❌145,000 ✅135,000" (or strike the old price through).
 * Returns the text with crossed-out amounts removed, plus those old amounts.
 */
export function splitStruckPrices(text: string): { clean: string; struck: number[] } {
  const struck: number[] = [];
  const clean = normalizePostText(text).replace(STRUCK_RE, (_m, amt: string) => {
    const n = toNum(amt);
    if (n >= 3000 && n <= 1500000) struck.push(n);
    return ' ';
  });
  return { clean, struck };
}

export function parsePriceEtb(text: string): number | undefined {
  const t = splitStruckPrices(text).clean;
  const patterns = [
    new RegExp(String.raw`[✅✔☑]\uFE0F?\s*(?:(?:price|ዋጋ|birr|br\.?|etb|ብር)[\s.:\-=]*)?` + AMOUNT, 'i'),
    new RegExp(String.raw`[💰💵]\uFE0F?\s*(?:(?:price|ዋጋ)[\s.:\-=]*)?` + AMOUNT, 'iu'),
    new RegExp(String.raw`(?:price|ዋጋ|birr|br\.?|etb|ብር)[\s.:\-=]*` + AMOUNT + String.raw`(?![\d])`, 'i'),
    new RegExp(AMOUNT + String.raw`\s*(?:birr|br\.?|etb|ብር)`, 'i'),
  ];
  for (const p of patterns) {
    const m = t.match(p);
    if (m) {
      const n = toNum(m[1]);
      if (n >= 3000 && n <= 1500000) return n;
    }
  }
  return undefined;
}

export function localParseListing(text: string): ParsedListing {
  const t = normalizePostText(text);
  const estimated: string[] = [];
  const warnings: string[] = [];
  const f: Partial<Listing> = {};

  f.brand = findBrand(t);
  if (!f.brand) { f.brand = 'Unknown'; estimated.push('brand'); }

  const modelMatch = t.match(/\b(ThinkPad\s+[A-Z]\d{1,3}[a-z]?(?:\s+Gen\s*\d)?|ThinkBook\s*\d*|EliteBook\s+\d{3,4}\s*G\d+|ProBook\s+\d{3,4}\s*G\d+|ZBook\s+\w+(?:\s+\d{2})?(?:\s+inch)?(?:\s+G\d+)?|OmniBook\s+\w+(?:\s+\w+)?|Victus\s*\d*|Omen\s*\d*|Envy\s*\w*|Spectre\s*\w*|Latitude\s+[E]?\d{4}|Precision\s+\d{4}|Inspiron\s+\d{4}|Vostro\s+\d{4}|XPS\s+\d{2}|Pavilion\s*\d{0,2}|MacBook\s+(?:Air|Pro)(?:\s+\d{2}["”]?)?(?:\s+\(?M\d\w*\)?)?(?:\s+\d{4})?|VivoBook\s*\d*|ZenBook\s*\d*|ROG\s+\w+|TUF\s+\w+(?:\s+\w\d+)?|Aspire\s*\d*|Nitro\s*\d*|Predator\s*\w*|IdeaPad\s*\w*|Legion\s*\w*|Yoga\s*\w*|Surface\s+\w+(?:\s+\d)?)/i);
  // Family names without a number ("Hp elitebook", "Dell latitude", "Lenovo x390"), common misspellings included.
  const family = modelMatch ? null : t.match(/\b(Eli?te?bo?o?k(?:\s+(?:folio|x360|\d{3,4}\s*G\d+|G\d+))?|Pro\s?book(?:\s+G\d+)?|ThinkPad(?:\s+(?:X1\s+\w+|[TLEXP]\d{1,3}\w?))?|X1\s+(?:Carbon|Yoga)|\bX\d{3}\b|\bT\d{3}[a-z]?\b|Latitude(?:\s+\d\w*)?|Precision|Inspiron|Vostro|Victo?us|Chromebook|Portege|Port[ée]g[ée]|Satellite|Tecra|Stream|15s|Vector\s*\d*|Katana\s*\d*|Thin\s*\d+|Tracer\s*\w*|Notebook\s*(?:Stream)?(?:\s*\d{3}[\s-]*G\d+)?)\b/i);
  if (modelMatch) f.model = modelMatch[1].replace(/\s+/g, ' ').trim();
  else if (family) {
    f.model = family[1].replace(/\s+/g, ' ').trim()
      .replace(/^eli?te?bo?o?k/i, 'EliteBook').replace(/^pro\s?book/i, 'ProBook').replace(/^victo?us/i, 'Victus')
      .replace(/^(\w)(\w*)/, (_m, a: string, b: string) => (b === b.toUpperCase() && b.length > 2 ? a.toUpperCase() + b.toLowerCase() : a.toUpperCase() + b))
      .replace(/\bg(\d+)\b/gi, 'G$1').replace(/^notebook\s*stream/i, 'Stream');
    estimated.push('model');
  } else { f.model = 'Unknown model'; estimated.push('model'); }

  const cpu = t.match(/\b(core\s*)?(i[3579])[\s\-]*(\d{4,5}[a-z]{0,2})?\b/i);
  const ryzen = t.match(/\bryzen\s*([3579])(?:\s*pro)?\s*(\d{4}[a-z]{0,2})?/i);
  const gen = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:gen|generation|ጀን)\b/i) || t.match(/\bgen(?:eration)?\s*[:\-]?\s*(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (ryzen) {
    f.cpu = `Ryzen ${ryzen[1]}${ryzen[2] ? ' ' + ryzen[2].toUpperCase() : ''}`;
    if (ryzen[2]) {
      // Rough Intel-equivalent generation for scoring: Ryzen 3000 ~ 8th gen ... 7000 ~ 13th gen.
      const series = parseInt(ryzen[2][0], 10);
      const map: Record<number, number> = { 2: 7, 3: 8, 4: 10, 5: 11, 6: 12, 7: 13, 8: 14 };
      if (map[series]) { f.cpuGen = map[series]; estimated.push('cpuGen'); }
    }
  } else if (cpu) {
    f.cpu = `Core ${cpu[2].toLowerCase()}${cpu[3] ? '-' + cpu[3].toUpperCase() : ''}`;
    if (cpu[3]) {
      const num = cpu[3].match(/^\d+/)![0];
      f.cpuGen = num.length === 5 ? parseInt(num.slice(0, 2), 10) : parseInt(num[0], 10);
    }
  } else if (/\b(celeron|pentium|athlon|snapdragon|mediatek)\b(?:\s*(?:silver|gold)?\s*([a-z]?\d{3,5}[a-z]?)\b(?!\s*(?:gb|tb)))?/i.test(t)) {
    const m = t.match(/\b(celeron|pentium|athlon|snapdragon|mediatek)\b(?:\s*(?:silver|gold)?\s*([a-z]?\d{3,5}[a-z]?)\b(?!\s*(?:gb|tb)))?/i)!;
    const fam = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
    f.cpu = m[2] ? `${fam} ${m[2].toUpperCase()}` : fam;
  } else if (/(?:core\s*)?ultra\s*([579])\b/i.test(t)) {
    const m = t.match(/(?:core\s*)?ultra\s*([579])\b/i)!;
    f.cpu = `Core Ultra ${m[1]}`;
    f.cpuGen = 14;
  } else if (/\bM[1-5](?:\s*(?:Pro|Max))?\b/.test(t) && /mac/i.test(t)) {
    f.cpu = `Apple ${t.match(/\bM[1-5](?:\s*(?:Pro|Max))?\b/)![0]}`;
  } else {
    f.cpu = 'Unknown CPU';
    estimated.push('cpu');
  }
  if (gen && !ryzen) f.cpuGen = parseInt(gen[1], 10);
  if (f.cpuGen == null) estimated.push('cpuGen');

  // Separators like "4-GB-RAM", "8 GB / RAM", "RAM: 16GB" are common in Telegram posts.
  const SEP = '[\\s\\-_:./|]*';
  const ram = t.match(new RegExp(`\\b(2|4|6|8|12|16|18|24|32|36|48|64)${SEP}gb?${SEP}(?:of\\s+)?(?:ram|ddr\\d?|lpddr\\d?x?|memory|unified)`, 'i'))
    || t.match(new RegExp(`\\b(?:ram|memory)${SEP}(2|4|6|8|12|16|24|32|64)${SEP}gb`, 'i'));
  // Bare "4GB" (no RAM/SSD word) next to a bigger storage size is the RAM, e.g. "HP 250 G7 4GB 500GB".
  const bareRam = !ram ? t.match(new RegExp(`\\b(2|4|6|8|12|16|32)${SEP}gb\\b(?!${SEP}(?:ssd|hdd|emmc|nvme|storage|rom|graphics|vram|gddr|video|dedicated))`, 'i')) : null;
  if (ram) f.ramGb = parseInt(ram[1], 10);
  else if (bareRam) f.ramGb = parseInt(bareRam[1], 10);
  else { f.ramGb = 8; estimated.push('ramGb'); }

  const SIZES = '32|64|120|128|160|180|240|250|256|320|480|500|512|640|750|1000';
  const st = t.match(new RegExp(`\\b(${SIZES}|1|2|4)${SEP}(gb|tb)${SEP}(?:nvme${SEP}|m\\.2${SEP}|pcie${SEP}|sata${SEP})*(ssd|hdd|emmc|nvme)`, 'i'))
    || t.match(new RegExp(`\\b(${SIZES}|1|2)${SEP}(gb|tb)${SEP}(?:[a-z]+${SEP}){1,2}(ssd|hdd|emmc|nvme)\\b`, 'i'))
    || t.match(new RegExp(`\\b(128|256|512|500|1000)()${SEP}(ssd|hdd|nvme)\\b`, 'i'))
    || t.match(new RegExp(`\\b(${SIZES})${SEP}(gb)${SEP}(ssd|hdd|nvme|m\\.2|emmc|storage|hard|rom)`, 'i'))
    || t.match(new RegExp(`\\b(?:ssd|hdd|storage|nvme)${SEP}(${SIZES})${SEP}(gb)()`, 'i'))
    || t.match(new RegExp(`\\b(1|2)${SEP}(tb|tera)${SEP}(ssd|hdd|nvme|m\\.2|emmc|storage)?`, 'i'))
    || t.match(new RegExp(`\\b(${SIZES})${SEP}(gb)()(?!${SEP}(?:ram|ddr|lpddr|memory|unified|graphics|vram|gddr))`, 'i'));
  if (st) {
    const n = parseInt(st[1], 10);
    f.storageGb = /^t/i.test(st[2] || '') ? n * 1000 : n;
    const kind = /^(storage|hard|rom)$/i.test(st[3] || '') ? (/hard/i.test(st[3]) ? 'hdd' : '') : (st[3] || '').toLowerCase();
    // No type given: 320/500/750 GB and 1-2 TB without "SSD" anywhere are almost always hard drives.
    const hddSize = [160, 250, 320, 500, 640, 750, 1000, 2000].includes(f.storageGb);
    f.storageType = (kind === 'hdd' ? 'HDD' : kind === 'emmc' ? 'eMMC' : kind ? 'SSD' : /hdd|hard\s*dis[ck]/i.test(t) ? 'HDD' : /ssd|nvme|m\.2/i.test(t) ? 'SSD' : hddSize ? 'HDD' : 'SSD') as StorageType;
    if (!kind && !/ssd|hdd|hard\s*dis[ck]/i.test(t)) estimated.push('storageType');
  } else {
    f.storageGb = 256;
    f.storageType = 'SSD';
    estimated.push('storageGb', 'storageType');
  }

  f.priceEtb = parsePriceEtb(t);
  if (!f.priceEtb) warnings.push('No ETB price found; please enter it.');

  const AM: Record<string, SubCity> = { 'ቦሌ': 'Bole', 'መገናኛ': 'Megenagna', 'ፒያሳ': 'Piazza', 'መርካቶ': 'Merkato', 'ሜክሲኮ': 'Mexico', 'ሲኤምሲ': 'CMC', 'ሳር ቤት': 'Sarbet', 'ሳርቤት': 'Sarbet', 'ካዛንቺስ': 'Kazanchis', 'አያት': 'Ayat', 'ገርጂ': 'Gerji' };
  const sc = SUB_CITIES.find((s) => new RegExp(`\\b${s}\\b`, 'i').test(t)) ?? Object.entries(AM).find(([k]) => t.includes(k))?.[1];
  f.subCity = (sc as SubCity) ?? null;
  if (!sc) estimated.push('subCity');

  const cond: Condition =
    /for parts|not working|broken|dead/i.test(t) ? 'For Parts'
      : /brand new|sealed|\bnew\b/i.test(t) ? 'New'
        : /like new|excellent|clean|ንፁህ/i.test(t) ? 'Like New'
          : 'Used - Good';
  f.condition = cond;
  if (cond === 'Used - Good') estimated.push('condition');

  const url = t.match(/https?:\/\/[^\s)<>"']+/i);
  if (url) f.postUrl = url[0].replace(/[.,]$/, '');

  const phone = t.match(/(?:\+?251|0)9\d{8}/);
  if (phone) f.notes = `Phone in post: ${phone[0]}`;

  const handle = t.match(/@([A-Za-z0-9_]{4,})/);
  if (handle) f.sellerName = '@' + handle[1];

  if (!f.sellerName && f.postUrl) {
    const tg = f.postUrl.match(/t\.me\/([A-Za-z0-9_]{4,})\//i);
    if (tg) { f.sellerName = '@' + tg[1]; }
  }
  f.platform = guessPlatform(t, f.postUrl ?? undefined);
  f.title = [f.brand !== 'Unknown' ? f.brand : '', f.model !== 'Unknown model' ? f.model : '', f.cpu !== 'Unknown CPU' ? f.cpu : '', f.ramGb ? `${f.ramGb}GB` : '', f.storageGb ? `${f.storageGb >= 1000 ? f.storageGb / 1000 + 'TB' : f.storageGb + 'GB'} ${f.storageType}` : '']
    .filter(Boolean).join(' ');
  f.description = text.slice(0, 1000);
  return { fields: f, estimated, warnings };
}

export function guessPlatform(text: string, url?: string): Platform {
  const s = `${url ?? ''} ${text}`.toLowerCase();
  if (s.includes('jiji')) return 'Jiji';
  if (s.includes('engocha')) return 'Engocha';
  if (s.includes('t.me') || s.includes('telegram')) return 'Telegram';
  if (s.includes('facebook') || s.includes('fb.com')) return 'Facebook';
  if (s.includes('instagram')) return 'Instagram';
  if (s.includes('tiktok')) return 'TikTok';
  return 'Other';
}

/** Turns "thinkpad 16gb under 30k in bole fresh" into filters. */
export function localNlToFilters(q: string): Partial<Filters> & { explanation: string[] } {
  const t = q.toLowerCase();
  const out: Partial<Filters> & { explanation: string[] } = { explanation: [] };
  const brand = findBrand(q);
  if (brand) { out.brands = [brand]; out.explanation.push(`brand ${brand}`); }
  const under = t.match(/(?:under|below|less than|max|<|upto|up to)\s*(?:etb|birr)?\s*(\d+(?:\.\d+)?)\s*(k)?/);
  if (under) { out.maxPrice = Math.round(parseFloat(under[1]) * (under[2] || parseFloat(under[1]) < 1000 ? 1000 : 1)); out.explanation.push(`max ETB ${out.maxPrice.toLocaleString()}`); }
  const over = t.match(/(?:over|above|more than|min|>|from)\s*(?:etb|birr)?\s*(\d+(?:\.\d+)?)\s*(k)?/);
  if (over) { out.minPrice = Math.round(parseFloat(over[1]) * (over[2] || parseFloat(over[1]) < 1000 ? 1000 : 1)); out.explanation.push(`min ETB ${out.minPrice.toLocaleString()}`); }
  const between = t.match(/(\d+)\s*k?\s*(?:-|to)\s*(\d+)\s*k/);
  if (between) {
    out.minPrice = parseInt(between[1], 10) * 1000; out.maxPrice = parseInt(between[2], 10) * 1000;
    out.explanation.push(`ETB ${out.minPrice.toLocaleString()}–${out.maxPrice.toLocaleString()}`);
  }
  const ram = t.match(/(\d{1,2})\s*gb\s*(?:ram)?/);
  if (ram && parseInt(ram[1], 10) <= 64) { out.minRamGb = parseInt(ram[1], 10); out.explanation.push(`≥${out.minRamGb}GB RAM`); }
  if (/\bssd\b/.test(t)) { out.storageType = 'SSD'; out.explanation.push('SSD'); }
  const gen = t.match(/(\d{1,2})(?:st|nd|rd|th)?\s*gen/);
  if (gen) { out.minCpuGen = parseInt(gen[1], 10); out.explanation.push(`gen ≥${out.minCpuGen}`); }
  const subs = SUB_CITIES.filter((s) => t.includes(s.toLowerCase()));
  if (subs.length) { out.subCities = [...subs]; out.explanation.push(`in ${subs.join(', ')}`); }
  if (/fresh|new post|last 5|just posted|today/.test(t)) { out.freshness = /today/.test(t) ? '24h' : '5h'; out.explanation.push(out.freshness === '5h' ? 'posted < 5h' : 'posted < 24h'); }
  if (/cheap|cheapest|lowest/.test(t)) { out.sort = 'priceAsc'; out.explanation.push('cheapest first'); }
  else if (/profit|flip|resell/.test(t)) { out.sort = 'profit'; out.explanation.push('highest profit first'); }
  else if (/best|deal/.test(t)) { out.sort = 'score'; out.explanation.push('best deal first'); }
  if (/gaming|gpu|graphics/.test(t)) { out.text = 'gtx'; out.explanation.push('has dedicated GPU (text "gtx")'); }
  if (!out.explanation.length) { out.text = q; out.explanation.push(`text search "${q}"`); }
  return out;
}
