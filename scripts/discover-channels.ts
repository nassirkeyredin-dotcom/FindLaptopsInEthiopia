/**
 * Daily discovery of new Addis Ababa laptop shops on Telegram.
 *
 * Telegram has no public directory or search that a script can use, so shops are found the way a
 * person would find them: by following the links that known shops' posts point to. For every known
 * channel we read its recent public posts and collect
 *   - channels its posts were forwarded from,
 *   - t.me/<name> links, and
 *   - @names mentioned in the text.
 * Each new name is then opened (t.me/s/<name>) and kept only if it is a public channel with at least
 * 3 priced laptop posts in the last 30 days and clear Ethiopian signs (birr/ETB, Amharic, 09… phone
 * numbers, Addis). Names that fail are remembered for 14 days so they aren't re-checked every day.
 *
 * What this misses: shops no known channel ever links to, private channels and groups, and shops
 * that only post on TikTok, Facebook or Jiji.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPage, parseChannelPage, postToListing, LAPTOP_RE, type ChannelCfg } from './fetch-telegram';

const here = dirname(fileURLToPath(import.meta.url));
const CFG = resolve(here, 'channels.json');
const OUT = resolve(here, 'discovered-channels.json');
const MAX_PROBES = 60;
const REJECT_DAYS = 14;

interface Discovered extends ChannelCfg { foundVia: string; firstSeen: string; laptopPosts: number }
interface Rejected { username: string; reason: string; checkedAt: string }
interface State { checkedAt?: string; added: Discovered[]; rejected: Rejected[] }

const NOT_NAMES = new Set(['share', 'joinchat', 'addstickers', 'proxy', 'iv', 'socks', 'login', 'setlanguage', 'addlist', 'boost', 'contact', 'gmail', 'yahoo', 'hotmail']);
const ETHIOPIA_RE = /(birr|\betb\b|ብር|ዋጋ|አዲስ|addis|ethiopia|\b09\d{8}\b|\b07\d{8}\b|\+2519\d{8}|ቦሌ|መገናኛ|ፒያሳ|bole|megenagna|piassa|piazza|merkato)/i;
const ADDIS_RE = /(addis|አዲስ|bole|ቦሌ|megenagna|መገናኛ|piassa|piazza|ፒያሳ|merkato|መርካቶ|mexico|ሜክሲኮ|kazanchis|ካዛንቺስ|cmc|ayat|gerji|sarbet)/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function namesIn(html: string): Map<string, string> {
  const out = new Map<string, string>();
  const add = (n: string, via: string) => {
    const name = n.replace(/^@/, '');
    if (name.length < 5 || name.length > 32 || /bot$/i.test(name) || NOT_NAMES.has(name.toLowerCase()) || /^\d+$/.test(name)) return;
    if (!out.has(name)) out.set(name, via);
  };
  for (const m of html.matchAll(/tgme_widget_message_forwarded_from_name"[^>]*href="https?:\/\/t\.me\/([A-Za-z][\w]{4,31})/g)) add(m[1], 'forwarded post');
  for (const m of html.matchAll(/href="https?:\/\/t\.me\/([A-Za-z][\w]{4,31})(?:[/?"])/g)) add(m[1], 'link in a post');
  for (const m of html.matchAll(/(?:^|[\s>(])@([A-Za-z][\w]{4,31})\b/g)) add(m[1], '@mention in a post');
  return out;
}

async function main() {
  const cfg = JSON.parse(readFileSync(CFG, 'utf8')) as { channels: ChannelCfg[] };
  const state: State = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { added: [], rejected: [] };
  const now = Date.now();
  state.rejected = state.rejected.filter((r) => now - +new Date(r.checkedAt) < REJECT_DAYS * 86400_000);
  const known = new Set([...cfg.channels.map((c) => c.username), ...state.added.map((c) => c.username)].map((n) => n.toLowerCase()));
  const recentlyRejected = new Set(state.rejected.map((r) => r.username.toLowerCase()));

  // 1. Collect candidate names from every known shop's recent posts.
  const candidates = new Map<string, string>();
  for (const ch of [...cfg.channels, ...state.added]) {
    try {
      const html = await fetchPage(ch.username);
      for (const [n, via] of namesIn(html)) {
        const k = n.toLowerCase();
        if (!known.has(k) && !recentlyRejected.has(k) && !candidates.has(k)) candidates.set(k, `${via} on @${ch.username}`);
      }
    } catch (e) { console.warn(`@${ch.username}: ${(e as Error).message}`); }
    await sleep(400);
  }
  // Names given on the command line (e.g. found by a web search) are checked the same way.
  for (const n of process.argv.slice(2)) {
    const k = n.replace(/^@|^https?:\/\/t\.me\/(s\/)?/g, '').split(/[/?]/)[0].toLowerCase();
    if (k && !known.has(k)) { recentlyRejected.delete(k); candidates.set(k, 'web search'); }
  }
  console.log(`Candidates: ${candidates.size} new names (checking up to ${MAX_PROBES})`);

  // 2. Open each candidate and keep real, active Ethiopian laptop shops.
  const cutoff = now - 30 * 86400_000;
  const fetchedAt = new Date().toISOString();
  let added = 0;
  const ordered = [...candidates].sort((a, b) => Number(b[1] === 'web search') - Number(a[1] === 'web search'));
  for (const [k, via] of ordered.slice(0, MAX_PROBES)) {
    const reject = (reason: string) => { state.rejected.push({ username: k, reason, checkedAt: fetchedAt }); };
    try {
      const html = await fetchPage(k);
      const page = parseChannelPage(html, k);
      if (!page.posts.length) { reject('not a public channel with a post preview'); continue; }
      const recent = page.posts.filter((p) => +new Date(p.datetime) >= cutoff);
      const text = recent.map((p) => p.text).join('\n');
      const laptopPosts = recent.filter((p) => LAPTOP_RE.test(p.text));
      const priced = recent.map((p) => postToListing(p, { username: k }, page.title ?? k, fetchedAt)).filter(Boolean);
      if (priced.length < 3) { reject(`only ${priced.length} priced laptop posts in 30 days`); continue; }
      if (!ETHIOPIA_RE.test(text)) { reject('no sign it sells in Ethiopia'); continue; }
      const username = page.posts[0]?.channel || k;
      state.added.push({
        username, name: page.title, city: ADDIS_RE.test(text) ? 'Addis Ababa' : 'Not stated', subCity: null,
        foundVia: via, firstSeen: fetchedAt, laptopPosts: laptopPosts.length,
      });
      known.add(username.toLowerCase());
      added++;
      console.log(`+ @${username} (${page.title}): ${priced.length} priced laptop posts, found via ${via}`);
    } catch (e) { reject(`could not open: ${(e as Error).message}`); }
    await sleep(500);
  }
  state.checkedAt = fetchedAt;
  writeFileSync(OUT, JSON.stringify(state, null, 1) + '\n');
  console.log(`Added ${added} new shop(s). Total found automatically: ${state.added.length}.`);
}

main();
