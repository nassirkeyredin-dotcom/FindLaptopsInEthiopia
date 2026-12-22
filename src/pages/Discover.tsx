import { useUi } from '../lib/hooks';
import type { Page } from '../types';
import { useMemo, useState } from 'react';
import { Filter, RotateCcw, Sparkles, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { useScored } from '../lib/hooks';
import { applyFilters, groupDuplicates } from '../lib/scoring';
import { aiNlToFilters } from '../lib/gemini';
import { localNlToFilters, KNOWN_BRANDS } from '../lib/localParse';
import { budgetRange } from '../lib/defaults';
import { CONDITIONS, PLATFORMS, SOURCE_TYPES, SUB_CITIES, type Filters } from '../types';
import { ListingCard } from '../components/ListingCard';
import { Empty, PageHeader, Toggle, cx , PageTabs } from '../components/ui';

export const DEFAULT_FILTERS: Filters = {
  text: '', budgetId: null, freshness: 'any', brands: [], conditions: [], subCities: [], platforms: [],
  sourceTypes: [], groupDuplicates: true, sort: 'score', storageType: '',
};

function Chips<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <span key={o} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={cx('chip', on ? 'border-royal bg-royal text-on-accent' : 'border-slate-300 bg-card text-slate-600 hover:border-royal')}>
            {o}
          </span>
        );
      })}
    </div>
  );
}

export default function Discover() {
  const ui = useUi();
  const { state, toast, now } = useStore();
  const { all } = useScored();
  const [f, setF] = useState<Filters>(() => {
    try { return { ...DEFAULT_FILTERS, ...JSON.parse(sessionStorage.getItem('eldf:filters') || '{}') }; } catch { return DEFAULT_FILTERS; }
  });
  const [nl, setNl] = useState('');
  const [nlNote, setNlNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const set = (patch: Partial<Filters>) => setF((cur) => {
    const next = { ...cur, ...patch };
    try { sessionStorage.setItem('eldf:filters', JSON.stringify(next)); } catch { /* storage unavailable */ }
    return next;
  });

  const results = useMemo(() => applyFilters(all, f, state.settings, now), [all, f, state.settings, now]);
  const groups = useMemo(() => (f.groupDuplicates ? groupDuplicates(results) : results.map((r) => ({ primary: r, dupes: [] }))), [results, f.groupDuplicates]);

  const runNl = async () => {
    if (!nl.trim()) return;
    setBusy(true);
    let parsed = null as (Partial<Filters> & { explanation: string[] }) | null;
    let via = 'local parser';
    try {
      parsed = await aiNlToFilters(state.settings, nl);
      if (parsed) via = 'Gemini';
    } catch (e) {
      toast(`Gemini failed, using local parser: ${(e as Error).message}`, 'error');
    }
    if (!parsed) parsed = localNlToFilters(nl);
    const { explanation, ...rest } = parsed;
    set({ ...DEFAULT_FILTERS, groupDuplicates: f.groupDuplicates, ...rest });
    setNlNote(`Interpreted by ${via}: ${explanation.join(', ') || 'no filters found'}`);
    setBusy(false);
  };

  const activeCount = [f.text, f.budgetId, f.minPrice, f.maxPrice, f.freshness !== 'any', f.brands.length, f.minRamGb, f.minStorageGb, f.storageType, f.minCpuGen, f.conditions.length, f.subCities.length, f.platforms.length, f.sourceTypes.length].filter(Boolean).length;

  return (
    <>
      <PageTabs tabs={[{ id: 'discover', label: 'All laptops' }, { id: 'best', label: 'Best deals' }]} active="discover" onPick={(id) => ui.go(id as Page)} />
      <PageHeader title="Find laptops" subtitle={`${f.groupDuplicates ? groups.length : results.length} laptop${(f.groupDuplicates ? groups.length : results.length) === 1 ? '' : 's'} match. Use the 12h / 24h / All switch at the top to look further back.`} />

      <div className="mb-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Sparkles className="absolute left-3 top-2.5 h-4 w-4 text-royal" />
            <input className="input pl-9" value={nl} onChange={(e) => setNl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runNl()}
              placeholder='Describe it: "ThinkPad 16GB under 60k in Bole"' />
          </div>
          <button className="btn btn-primary" onClick={runNl} disabled={busy}>{busy ? 'Thinking…' : 'Search'}</button>
        </div>
        <div className="mt-1.5 text-[11px] text-slate-500">
          {nlNote ?? 'Type what you want in your own words and press Search: it fills in the filters below for you.'}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="input w-full sm:max-w-xs" placeholder="Filter by a word in the title…" value={f.text} onChange={(e) => set({ text: e.target.value })} />
        <select className="input min-w-0 grow basis-[40%] sm:w-auto sm:grow-0 sm:basis-auto" value={f.sort} onChange={(e) => set({ sort: e.target.value as Filters['sort'] })}>
          <option value="score">Sort: Deal score</option>
          <option value="priceAsc">Sort: Price (low → high)</option>
          <option value="priceDesc">Sort: Price (high → low)</option>
          <option value="profit">Sort: Est. profit</option>
          <option value="newest">Sort: Newest</option>
        </select>
        <select className="input min-w-0 grow basis-[40%] sm:w-auto sm:grow-0 sm:basis-auto" value={f.freshness} onChange={(e) => set({ freshness: e.target.value as Filters['freshness'] })}>
          <option value="any">Any time</option>
          <option value="5h">Last 5 Hours (Fresh)</option>
          <option value="12h">Last 12 hours</option>
          <option value="24h">Last 24 hours</option>
          <option value="3d">Last 3 days</option>
          <option value="7d">Last 7 days</option>
        </select>
        <Toggle checked={f.groupDuplicates} onChange={(v) => set({ groupDuplicates: v })} label="Hide repeat posts" />
        <Toggle checked={!!f.verifiedOnly} onChange={(v) => set({ verifiedOnly: v })} label="Price checked only" />
        <button className="btn btn-ghost" onClick={() => setShowFilters((s) => !s)}><Filter className="h-4 w-4" /> Filters{activeCount ? ` (${activeCount})` : ''}</button>
        {activeCount > 0 && <button className="btn btn-ghost" onClick={() => { set(DEFAULT_FILTERS); setNlNote(null); }}><RotateCcw className="h-4 w-4" /> Reset</button>}
      </div>

      <div className="-mx-3 mb-3 flex items-center gap-1.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0">
        <span className="mr-1 text-xs font-medium text-slate-500">Budget:</span>
        {state.settings.budgets.map((b) => (
          <span key={b.id} className={cx('chip', f.budgetId === b.id ? 'border-royal bg-royal text-on-accent' : 'border-slate-300 bg-card text-slate-700 hover:border-royal')}
            onClick={() => set({ budgetId: f.budgetId === b.id ? null : b.id })}>
            {budgetRange(b)}
          </span>
        ))}
        <span className="ml-2 text-xs text-slate-500">Custom:</span>
        <input className="input w-24 py-1" type="number" placeholder="min" value={f.minPrice ?? ''} onChange={(e) => set({ minPrice: e.target.value ? +e.target.value : undefined })} />
        <span className="text-slate-400">–</span>
        <input className="input w-24 py-1" type="number" placeholder="max" value={f.maxPrice ?? ''} onChange={(e) => set({ maxPrice: e.target.value ? +e.target.value : undefined })} />
      </div>

      {showFilters && (
        <div className="card mb-4 grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
          <div><div className="label">Brand</div><Chips options={KNOWN_BRANDS.slice(0, 7)} value={f.brands} onChange={(v) => set({ brands: v })} /></div>
          <div><div className="label">Sub-city</div><Chips options={SUB_CITIES} value={f.subCities} onChange={(v) => set({ subCities: v })} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Min RAM</label>
              <select className="input" value={f.minRamGb ?? ''} onChange={(e) => set({ minRamGb: e.target.value ? +e.target.value : undefined })}>
                <option value="">Any</option>{[4, 8, 16, 32].map((n) => <option key={n} value={n}>{n} GB+</option>)}
              </select></div>
            <div><label className="label">Min storage</label>
              <select className="input" value={f.minStorageGb ?? ''} onChange={(e) => set({ minStorageGb: e.target.value ? +e.target.value : undefined })}>
                <option value="">Any</option>{[128, 256, 512, 1000].map((n) => <option key={n} value={n}>{n >= 1000 ? '1 TB' : n + ' GB'}+</option>)}
              </select></div>
            <div><label className="label">Storage type</label>
              <select className="input" value={f.storageType ?? ''} onChange={(e) => set({ storageType: e.target.value as Filters['storageType'] })}>
                <option value="">Any</option><option>SSD</option><option>HDD</option><option>eMMC</option>
              </select></div>
            <div><label className="label">Min CPU gen</label>
              <select className="input" value={f.minCpuGen ?? ''} onChange={(e) => set({ minCpuGen: e.target.value ? +e.target.value : undefined })}>
                <option value="">Any</option>{[6, 7, 8, 10, 11, 12].map((n) => <option key={n} value={n}>{n}th+</option>)}
              </select></div>
          </div>
          <div className="space-y-3">
            <div><div className="label">Condition</div><Chips options={CONDITIONS} value={f.conditions} onChange={(v) => set({ conditions: v })} /></div>
            <div><div className="label">Platform</div><Chips options={PLATFORMS} value={f.platforms} onChange={(v) => set({ platforms: v })} /></div>
            <div><div className="label">Source type</div><Chips options={SOURCE_TYPES} value={f.sourceTypes} onChange={(v) => set({ sourceTypes: v })} /></div>
          </div>
        </div>
      )}

      {groups.length === 0 ? (
        <Empty title="No laptops match">
          Try widening the budget or freshness.{' '}
          {activeCount > 0 && <button className="text-royal underline" onClick={() => set(DEFAULT_FILTERS)}><X className="inline h-3 w-3" /> clear filters</button>}
        </Empty>
      ) : (
        <div className="stagger grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {groups.map((g) => <ListingCard key={g.primary.listing.id} s={g.primary} dupes={g.dupes.length} />)}
        </div>
      )}
    </>
  );
}
