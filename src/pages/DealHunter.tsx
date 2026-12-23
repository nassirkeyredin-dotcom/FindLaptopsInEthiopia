import { useMemo, useState } from 'react';
import { ExternalLink, ImageIcon, Laptop, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { inMarket } from '../lib/scoring';
import { etb, hoursSince, relTime } from '../lib/format';
import { DEFAULT_HUNTER, HUNTER_BRANDS } from '../lib/defaults';
import { ScanPanel } from '../components/ScanPanel';
import { cx, LaptopImage } from '../components/ui';
import type { HunterProfile, Listing, ReviewPost } from '../types';

type View = 'matches' | 'review' | 'all';

/** One row of the hunter table: a priced listing, or a post the fetcher couldn't price. */
interface Row {
  id: string;
  channel: string;
  postedAt: string;
  postUrl: string;
  title: string;
  text: string;
  hasPhoto: boolean;
  imageUrl: string | null;
  priceEtb: number | null;
  brand: string | null;
  cpu: string | null;
  ramGb: number | null;
  storage: string | null;
  status: 'sold' | 'match' | 'review' | 'other';
  reasons: string[];
  listing?: Listing;
}

const isChromebook = (t: string) => /chromebook/i.test(t);
const STAT_HUE: Record<string, string> = {
  'Active sources': '#2563eb',  // blue
  'Posts collected': '#0d9488', // teal
  'Budget matches': '#059669',  // emerald
  'Needs review': '#d97706',    // amber
};
const etbK = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
const brandLabel = (b: string) => (b === 'Google' ? 'Google Chromebook' : b);

function matchesProfile(l: Listing, p: HunterProfile) {
  const brandOk = p.brands.some((b) => b.toLowerCase() === l.brand.toLowerCase() || (b === 'Google' && isChromebook(`${l.title} ${l.model}`)));
  return brandOk && l.priceEtb >= p.minEtb && l.priceEtb <= p.maxEtb;
}

/** Why a priced listing still needs a human look: anything the reader had to guess. */
function reviewReasons(l: Listing): string[] {
  const est = l.aiEstimatedFields ?? [];
  const r: string[] = [];
  if (l.brand === 'Unknown') r.push('Brand unclear');
  if (est.includes('priceEtb') || l.verification?.status === 'price_unclear') r.push('Price unclear');
  if (est.includes('ramGb')) r.push('RAM not stated');
  if (est.includes('storageGb')) r.push('Storage not stated');
  if (est.includes('cpu')) r.push('CPU not stated');
  return r;
}

function fromListing(l: Listing, p: HunterProfile): Row {
  const sold = l.verification?.status === 'sold' || l.verification?.status === 'link_dead';
  const reasons = reviewReasons(l);
  const match = matchesProfile(l, p);
  return {
    id: l.id, channel: l.postUrl?.match(/t\.me\/([^/]+)/)?.[1] ?? l.sellerName, postedAt: l.postedAt, postUrl: l.postUrl ?? '',
    title: l.title, text: l.description || l.title, hasPhoto: !!l.imageUrl, imageUrl: l.imageUrl ?? null, priceEtb: l.priceEtb,
    brand: l.brand === 'Unknown' ? null : l.brand, cpu: (l.aiEstimatedFields ?? []).includes('cpu') ? null : l.cpu,
    ramGb: (l.aiEstimatedFields ?? []).includes('ramGb') ? null : l.ramGb,
    storage: (l.aiEstimatedFields ?? []).includes('storageGb') ? null : `${l.storageGb >= 1000 ? l.storageGb / 1000 + 'TB' : l.storageGb + 'GB'} ${l.storageType}`,
    status: sold ? 'sold' : match ? 'match' : reasons.length ? 'review' : 'other',
    reasons, listing: l,
  };
}

function fromReview(r: ReviewPost): Row {
  return {
    id: r.id, channel: r.channel, postedAt: r.postedAt, postUrl: r.postUrl, text: r.text, hasPhoto: r.hasPhoto, imageUrl: null,
    title: (r.text.split('\n').map((x) => x.replace(/[^\p{L}\p{N}\s"'.,/()+-]/gu, '').trim()).find((x) => x.length > 4) ?? 'Laptop post').slice(0, 90),
    priceEtb: null, brand: r.brand, cpu: r.cpu, ramGb: r.ramGb, storage: r.storage, status: 'review', reasons: [r.reason],
  };
}

function StatusTag({ row }: { row: Row }) {
  const cls = {
    sold: 'bg-slate-200 text-slate-600',
    match: 'bg-emerald-600 text-white',
    review: 'bg-amber-100 text-amber-900',
    other: 'bg-surface text-slate-500 ring-1 ring-inset ring-slate-200',
  }[row.status];
  const label = { sold: 'Sold', match: 'Budget match', review: 'Review', other: 'Outside budget' }[row.status];
  return <span className={cx('inline-block whitespace-nowrap rounded-[3px] px-1.5 py-px text-[10px] font-bold uppercase tracking-[0.06em]', cls)}>{label}</span>;
}

function Specs({ row }: { row: Row }) {
  return (
    <span className="text-slate-700">
      {row.brand ? brandLabel(row.brand) : <span className="text-slate-400">Brand unclear</span>} · {row.cpu ?? <span className="text-slate-400">CPU ?</span>} ·{' '}
      {row.ramGb ? `${row.ramGb}GB RAM` : <span className="text-slate-400">RAM ?</span>} · {row.storage ?? <span className="text-slate-400">Storage ?</span>}
    </span>
  );
}

function ProfileEditor({ profile, onChange, onClose }: { profile: HunterProfile; onChange: (p: HunterProfile) => void; onClose: () => void }) {
  const [min, setMin] = useState(String(profile.minEtb));
  const [max, setMax] = useState(String(profile.maxEtb));
  const save = () => {
    const a = Math.max(0, Number(min.replace(/\D/g, '')) || 0);
    const b = Math.max(a, Number(max.replace(/\D/g, '')) || a);
    onChange({ ...profile, minEtb: a, maxEtb: b });
  };
  const toggle = (b: string) => onChange({ ...profile, brands: profile.brands.includes(b) ? profile.brands.filter((x) => x !== b) : [...profile.brands, b] });
  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block w-36"><span className="label">Min ETB</span><input className="input num" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} onBlur={save} /></label>
        <label className="block w-36"><span className="label">Max ETB</span><input className="input num" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} onBlur={save} /></label>
        <button className="btn btn-ghost btn-sm ml-auto" onClick={() => { onChange(DEFAULT_HUNTER); setMin(String(DEFAULT_HUNTER.minEtb)); setMax(String(DEFAULT_HUNTER.maxEtb)); }}>Reset to 20k–50k, 5 brands</button>
      </div>
      <div>
        <div className="label">Brands</div>
        <div className="flex flex-wrap gap-2">
          {HUNTER_BRANDS.map((b) => (
            <button key={b} onClick={() => toggle(b)} className={cx('rounded-full border px-3 py-1 text-xs font-medium transition-colors', profile.brands.includes(b) ? 'border-slate-900 bg-slate-900 text-paper' : 'border-slate-300 text-slate-600 hover:border-slate-900')}>{brandLabel(b)}</button>
          ))}
        </div>
      </div>
      <div className="flex justify-end"><button className="btn btn-primary btn-sm" onClick={() => { save(); onClose(); }}>Done</button></div>
    </div>
  );
}

export default function DealHunter() {
  const { state, updateSettings, liveFeed, now } = useStore();
  const { all } = useScored();
  const ui = useUi();
  const profile = state.settings.hunter ?? DEFAULT_HUNTER;
  const [view, setView] = useState<View>('matches');
  const [editing, setEditing] = useState(false);
  // Like the Mac app, this page shows every recent post by default; it has its own time filter.
  // Choices run from 1 hour to 3 days; nothing older than 3 days is shown here.
  const [win, setWin] = useState<number>(() => { const v = Number(sessionStorage.getItem('eldf:hunterWin')); return [1, 3, 5, 12, 24, 72].includes(v) ? v : 72; });
  const pickWin = (h: number) => { setWin(h); sessionStorage.setItem('eldf:hunterWin', String(h)); };

  const rows = useMemo(() => {
    const inWindow = (iso: string) => hoursSince(iso, now) <= win;
    const listed = all
      .map((s) => s.listing)
      .filter((l) => (!state.settings.addisOnly || l.city.toLowerCase().includes('addis')) && inWindow(l.postedAt))
      .map((l) => fromListing(l, profile));
    const ids = new Set(listed.map((r) => r.id));
    const unpriced = (liveFeed.review ?? [])
      .filter((r) => !ids.has(r.id) && (!state.settings.addisOnly || r.city.toLowerCase().includes('addis')) && inWindow(r.postedAt))
      .map(fromReview);
    // The same ad reposted by a sister channel (same text and price) is shown once.
    const seen = new Set<string>();
    return [...listed, ...unpriced]
      .sort((a, b) => +new Date(b.postedAt) - +new Date(a.postedAt))
      .filter((r) => {
        const key = `${r.priceEtb ?? ''}|${r.text.replace(/\W+/g, '').toLowerCase().slice(0, 80)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [all, liveFeed.review, profile, state.settings.addisOnly, win, now]);

  const counts = {
    matches: rows.filter((r) => r.status === 'match').length,
    review: rows.filter((r) => r.status !== 'sold' && r.reasons.length > 0).length,
    all: rows.length,
  };
  const shown = rows.filter((r) => (view === 'all' ? true : view === 'matches' ? r.status === 'match' : r.status !== 'sold' && r.reasons.length > 0)).slice(0, 200);
  const sources = liveFeed.sources?.filter((s) => s.ok).length ?? new Set(state.listings.filter((l) => inMarket(l, state.settings)).map((l) => l.sellerId)).size;
  const windowLabel = win === 72 ? 'the last 3 days' : win === 1 ? 'the last hour' : `the last ${win} hours`;

  const stats: { label: string; value: number; view?: View }[] = [
    { label: 'Active sources', value: sources },
    { label: 'Posts collected', value: counts.all, view: 'all' },
    { label: 'Budget matches', value: counts.matches, view: 'matches' },
    { label: 'Needs review', value: counts.review, view: 'review' },
  ];
  const tabs: { id: View; label: string }[] = [
    { id: 'matches', label: 'Matching deals' },
    { id: 'review', label: 'Needs review' },
    { id: 'all', label: 'All posts' },
  ];

  const statCaption: Record<string, string> = {
    'Active sources': 'Telegram shops read',
    'Posts collected': `in ${windowLabel}`,
    'Budget matches': `${etbK(profile.minEtb)}–${etbK(profile.maxEtb)}, your brands`,
    'Needs review': 'price, brand or spec missing',
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Ethiopia Laptop Deal Hunter</h1>

      <ScanPanel />

      {/* Four coloured stat boxes; each tint is mixed into the card colour so it works in light and dark */}
      <section className="stagger grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {stats.map((s) => {
          const active = s.view === view;
          const hue = STAT_HUE[s.label];
          return (
            <button key={s.label} disabled={!s.view} onClick={() => s.view && setView(s.view)}
              style={{ background: `color-mix(in oklab, ${hue} ${active ? 22 : 13}%, var(--card))`, borderColor: `color-mix(in oklab, ${hue} ${active ? 70 : 30}%, var(--card))` }}
              className={cx('group relative overflow-hidden rounded-lg border-2 p-4 text-left transition-[transform,box-shadow] duration-200 sm:p-5', s.view && 'enabled:hover:-translate-y-0.5 enabled:hover:shadow-md', active && 'shadow-sm')}>
              <span aria-hidden className="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-25" style={{ background: hue }} />
              <div className="kicker" style={{ color: `color-mix(in oklab, ${hue} 75%, var(--ink))` }}>{s.label}</div>
              <div className="num mt-1 font-display text-4xl font-semibold leading-none tracking-tight sm:text-5xl" style={{ color: `color-mix(in oklab, ${hue} 80%, var(--ink))` }}>{s.value}</div>
              <div className="mt-1.5 text-xs text-slate-600">{statCaption[s.label]}</div>
            </button>
          );
        })}
      </section>

      <section className="min-w-0">
        {/* Toolbar: sticks under the header while scrolling */}
        <div className="sticky top-14 z-10 -mx-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-paper/90 px-4 py-2 backdrop-blur sm:top-16 sm:-mx-8 sm:px-8">
          <nav className="flex rounded-full border border-slate-300 p-0.5" aria-label="View">
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setView(t.id)} aria-pressed={view === t.id}
                className={cx('whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors sm:px-4', view === t.id ? 'bg-slate-900 text-paper' : 'text-slate-600 hover:text-slate-900')}>
                {t.label} <span className={cx('num ml-0.5', view === t.id ? 'opacity-70' : 'text-slate-400')}>{counts[t.id]}</span>
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            <select aria-label="Posted within" className="input !w-auto !rounded-full !py-1.5 !pl-3 !pr-8 text-[13px]" value={win} onChange={(e) => pickWin(Number(e.target.value))}>
              <option value={72}>Last 3 days</option>
              <option value={24}>Last 24 hours</option>
              <option value={12}>Last 12 hours</option>
              <option value={5}>Last 5 hours</option>
              <option value={3}>Last 3 hours</option>
              <option value={1}>Last 1 hour</option>
            </select>
            <button className={cx('btn btn-sm !rounded-full border', editing ? 'border-slate-900 bg-slate-900 text-paper' : 'border-slate-300 text-slate-700 hover:border-slate-900')} onClick={() => setEditing((e) => !e)} aria-pressed={editing}>
              <SlidersHorizontal size={14} /> <span className="max-sm:hidden">Budget</span>
            </button>
          </div>
        </div>

        {editing && <div className="mt-3"><ProfileEditor profile={profile} onChange={(p) => updateSettings({ hunter: p })} onClose={() => setEditing(false)} /></div>}

        {shown.length === 0 ? (
          <div className="mt-6 rounded-md border border-dashed border-slate-300 px-6 py-12 text-center text-sm text-slate-500">
            <p className="font-display text-xl text-slate-900">Nothing here yet.</p>
            <p className="mt-1">No posts in this view for {windowLabel}.</p>
            {win < 5 && <p className="mt-1">The shops are scanned every hour, so posts from the last few minutes may not be in yet.</p>}
            {win < 72 && (
              <div className="mt-4 flex justify-center gap-2">
                {win < 24 && <button className="btn btn-secondary btn-sm" onClick={() => pickWin(24)}>Show last 24 hours</button>}
                <button className="btn btn-secondary btn-sm" onClick={() => pickWin(72)}>Show the last 3 days</button>
              </div>
            )}
          </div>
        ) : (
          <ol key={view + win} className="stagger mt-1 divide-y divide-slate-200 border-b border-slate-200">
            {shown.map((r) => (
              <li key={r.id} className="group relative grid grid-cols-[84px_1fr] gap-x-4 gap-y-1 py-4 transition-colors hover:bg-surface/60 sm:grid-cols-[128px_1fr_auto] sm:gap-x-6 sm:px-2">
                {r.status === 'match' && <span aria-hidden className="absolute -left-3 top-4 bottom-4 w-[3px] rounded-full bg-royal sm:-left-1" />}
                <button type="button" onClick={() => r.listing ? ui.openListing(r.listing.id) : window.open(r.postUrl, '_blank', 'noopener')}
                  className="row-span-2 self-start overflow-hidden rounded-[3px] ring-1 ring-slate-200 sm:row-span-1" aria-label={`Open ${r.title}`}>
                  {r.imageUrl
                    ? <LaptopImage src={r.imageUrl} brand={r.brand ?? 'Laptop'} className="aspect-[4/3] w-full transition-transform duration-500 group-hover:scale-[1.04]" />
                    : <div className="flex aspect-[4/3] w-full flex-col items-center justify-center bg-surface text-slate-400">
                        {r.hasPhoto ? <ImageIcon size={20} strokeWidth={1.4} /> : <Laptop size={22} strokeWidth={1.3} />}
                        <span className="mt-1 text-[9px] font-semibold uppercase tracking-wider">{r.hasPhoto ? 'Photo in post' : 'No photo'}</span>
                      </div>}
                </button>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">@{r.channel}</span>
                    <span aria-hidden>·</span>
                    <span>{relTime(r.postedAt, now)}</span>
                    <StatusTag row={r} />
                  </div>
                  <h3 className="mt-1 line-clamp-2 font-display text-[17px] font-semibold leading-snug tracking-tight text-slate-900 sm:text-lg">{r.title}</h3>
                  <div className="num mt-1 font-display text-xl font-semibold text-slate-900 sm:hidden">{r.priceEtb ? etb(r.priceEtb) : <span className="font-sans text-sm font-normal text-slate-400">Price not stated</span>}</div>
                  <div className="mt-1 text-[13px]"><Specs row={r} /></div>
                  {r.reasons.length > 0 && r.status !== 'sold' && <div className="mt-1 text-xs text-amber-700">Missing: {r.reasons.map((x) => x.replace(/ (not stated|unclear)$/i, '').toLowerCase()).join(', ')}</div>}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                    <a href={r.postUrl} target="_blank" rel="noreferrer" className="link-u inline-flex items-center gap-1 font-semibold text-royal">Open original post <ExternalLink size={12} /></a>
                    {r.listing && <button className="text-slate-500 transition-colors hover:text-slate-900" onClick={() => ui.openListing(r.listing!.id)}>Details</button>}
                  </div>
                </div>

                <div className="hidden text-right sm:block">
                  <div className="num whitespace-nowrap font-display text-2xl font-semibold tracking-tight text-slate-900">{r.priceEtb ? etb(r.priceEtb) : <span className="font-sans text-sm font-normal text-slate-400">Price not stated</span>}</div>
                  {r.listing && r.priceEtb && r.status === 'match' && <div className="mt-1 text-[11px] text-slate-500">within {etbK(profile.minEtb)}–{etbK(profile.maxEtb)}</div>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="text-xs text-slate-500">
        Budget {etb(profile.minEtb)}–{etb(profile.maxEtb)} · {profile.brands.map(brandLabel).join(', ') || 'no brands'} · new and used ·{' '}
        <button className="link-u text-slate-700" onClick={() => setEditing(true)}>change</button>
      </p>
    </div>
  );
}
