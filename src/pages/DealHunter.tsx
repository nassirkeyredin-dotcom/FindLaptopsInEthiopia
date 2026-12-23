import { useMemo, useState } from 'react';
import { ExternalLink, ImageIcon, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { inMarket } from '../lib/scoring';
import { etb, hoursSince, relTime } from '../lib/format';
import { DEFAULT_HUNTER, HUNTER_BRANDS } from '../lib/defaults';
import { ScanPanel } from '../components/ScanPanel';
import { cx } from '../components/ui';
import type { HunterProfile, Listing, ReviewPost } from '../types';

type View = 'matches' | 'review' | 'all';

/** One row of the hunter table: a priced listing, or a post the fetcher couldn't price. */
interface Row {
  id: string;
  channel: string;
  postedAt: string;
  postUrl: string;
  text: string;
  hasPhoto: boolean;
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
    text: l.description || l.title, hasPhoto: !!l.imageUrl, priceEtb: l.priceEtb,
    brand: l.brand === 'Unknown' ? null : l.brand, cpu: (l.aiEstimatedFields ?? []).includes('cpu') ? null : l.cpu,
    ramGb: (l.aiEstimatedFields ?? []).includes('ramGb') ? null : l.ramGb,
    storage: (l.aiEstimatedFields ?? []).includes('storageGb') ? null : `${l.storageGb >= 1000 ? l.storageGb / 1000 + 'TB' : l.storageGb + 'GB'} ${l.storageType}`,
    status: sold ? 'sold' : match ? 'match' : reasons.length ? 'review' : 'other',
    reasons, listing: l,
  };
}

function fromReview(r: ReviewPost): Row {
  return {
    id: r.id, channel: r.channel, postedAt: r.postedAt, postUrl: r.postUrl, text: r.text, hasPhoto: r.hasPhoto,
    priceEtb: null, brand: r.brand, cpu: r.cpu, ramGb: r.ramGb, storage: r.storage, status: 'review', reasons: [r.reason],
  };
}

function StatusTag({ row }: { row: Row }) {
  const cls = {
    sold: 'bg-slate-100 text-slate-600 ring-slate-300',
    match: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    review: 'bg-amber-50 text-amber-800 ring-amber-200',
    other: 'bg-surface text-slate-600 ring-slate-200',
  }[row.status];
  const label = { sold: 'Marked sold', match: 'Budget match', review: 'Review', other: 'Outside profile' }[row.status];
  return (
    <div className="space-y-1">
      <span className={cx('inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset', cls)}>{label}</span>
      {row.reasons.length > 0 && row.status !== 'sold' && <div className="text-[11px] leading-snug text-slate-500">{row.reasons.join(' · ')}</div>}
    </div>
  );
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

  return (
    <div className="stagger space-y-6 sm:space-y-8">
      <header className="border-b border-slate-900 pb-4">
        <div className="kicker">Private sourcing dashboard · Dashboard alerts only</div>
        <h1 className="mt-2 font-display text-[clamp(1.9rem,6vw,3.2rem)] font-semibold leading-[1.02] tracking-tight text-slate-900">Ethiopia Laptop Deal Hunter</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Laptop posts from Addis Ababa Telegram shops, {windowLabel}. The shops are scanned every 5 hours, so the 1–3 hour views are often empty between scans. Matches are posts in your budget and brands that aren't sold. Posts with a missing price, brand or spec also go to Needs review.
        </p>
      </header>

      <ScanPanel />

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-slate-200 bg-slate-200 md:grid-cols-4">
        {stats.map((s) => (
          <button key={s.label} disabled={!s.view} onClick={() => s.view && setView(s.view)}
            className={cx('bg-card p-4 text-left transition-colors enabled:hover:bg-surface', s.view === view && 'bg-surface')}>
            <div className="kicker">{s.label}</div>
            <div className="num mt-1 font-display text-3xl font-semibold text-slate-900">{s.value}</div>
          </button>
        ))}
      </section>

      <section className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200">
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setView(t.id)}
                className={cx('whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors', view === t.id ? 'border-royal text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900')}>
                {t.label} <span className="num text-slate-400">{counts[t.id]}</span>
              </button>
            ))}
          </nav>
          <div className="mb-1 flex items-center gap-2">
            <select aria-label="Posted within" className="input !w-auto !py-1 text-xs" value={win} onChange={(e) => pickWin(Number(e.target.value))}>
              <option value={72}>Last 3 days</option>
              <option value={24}>Last 24 hours</option>
              <option value={12}>Last 12 hours</option>
              <option value={5}>Last 5 hours</option>
              <option value={3}>Last 3 hours</option>
              <option value={1}>Last 1 hour</option>
            </select>
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing((e) => !e)}><SlidersHorizontal size={14} /> Budget profile</button>
          </div>
        </div>

        {editing && <div className="mt-4"><ProfileEditor profile={profile} onChange={(p) => updateSettings({ hunter: p })} onClose={() => setEditing(false)} /></div>}

        {shown.length === 0 ? (
          <div className="mt-6 rounded-md border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            <p>No posts in this view for {windowLabel}.</p>{win < 5 && <p className="mt-1">The shops are scanned every 5 hours, so very recent posts may not be in yet.</p>}
            {win < 72 && (
              <div className="mt-3 flex justify-center gap-2">
                {win < 24 && <button className="btn btn-secondary btn-sm" onClick={() => pickWin(24)}>Show last 24 hours</button>}
                {win < 72 && <button className="btn btn-secondary btn-sm" onClick={() => pickWin(72)}>Show the last 3 days</button>}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Desktop: the hunter table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-[11px] uppercase tracking-[0.12em] text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Source / time</th>
                    <th className="py-2 pr-4 font-semibold">Listing</th>
                    <th className="py-2 pr-4 font-semibold">Price</th>
                    <th className="py-2 pr-4 font-semibold">Specs</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className="border-b border-slate-200 align-top transition-colors hover:bg-surface">
                      <td className="py-3 pr-4"><b className="text-slate-900">@{r.channel}</b><div className="text-xs text-slate-500">{relTime(r.postedAt, now)}</div></td>
                      <td className="max-w-md py-3 pr-4">
                        <a href={r.postUrl} target="_blank" rel="noreferrer" className="link-u inline-flex items-center gap-1 font-medium text-royal">Open original post <ExternalLink size={12} /></a>
                        <p className="mt-1 line-clamp-2 text-slate-600">{r.text.replace(/\s+/g, ' ').slice(0, 180)}</p>
                        <div className="mt-1 flex gap-2">
                          {r.hasPhoto && <span className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-[11px] text-slate-600"><ImageIcon size={11} /> Photo attached</span>}
                          {r.listing && <button className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline" onClick={() => ui.openListing(r.listing!.id)}>Details</button>}
                        </div>
                      </td>
                      <td className="num whitespace-nowrap py-3 pr-4 font-semibold text-slate-900">{r.priceEtb ? etb(r.priceEtb) : <span className="font-normal text-slate-400">Not stated</span>}</td>
                      <td className="py-3 pr-4"><Specs row={r} /></td>
                      <td className="py-3"><StatusTag row={r} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone: stacked rows */}
            <ul className="mt-2 divide-y divide-slate-200 md:hidden">
              {shown.map((r) => (
                <li key={r.id} className="py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500"><b className="text-slate-900">@{r.channel}</b> · {relTime(r.postedAt, now)}</div>
                      <div className="num mt-1 text-lg font-semibold text-slate-900">{r.priceEtb ? etb(r.priceEtb) : <span className="text-base font-normal text-slate-400">Price not stated</span>}</div>
                    </div>
                    <StatusTag row={r} />
                  </div>
                  <div className="mt-1 text-sm"><Specs row={r} /></div>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{r.text.replace(/\s+/g, ' ').slice(0, 140)}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                    <a href={r.postUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-royal">Open original post <ExternalLink size={13} /></a>
                    {r.listing && <button className="text-slate-500 hover:text-slate-900" onClick={() => ui.openListing(r.listing!.id)}>Details</button>}
                    {r.hasPhoto && <span className="inline-flex items-center gap-1 text-xs text-slate-500"><ImageIcon size={12} /> Photo</span>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <p className="text-xs text-slate-500">
        Budget: {etb(profile.minEtb)}–{etb(profile.maxEtb)} · Brands: {profile.brands.map(brandLabel).join(', ') || 'none'} · New and used ·{' '}
        <button className="underline underline-offset-2 hover:text-slate-900" onClick={() => setEditing(true)}>change</button>
      </p>
    </div>
  );
}
