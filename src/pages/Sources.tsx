import { useRef, useState } from 'react';
import { ClipboardPaste, Download, FileUp, PlayCircle, Plus, Radio, Sparkles } from 'lucide-react';
import { useStore } from '../lib/store';
import { aiParseListing, hasGemini } from '../lib/gemini';
import { localParseListing } from '../lib/localParse';
import { CSV_COLUMNS, parseCsv, toCsv } from '../lib/csv';
import { isPlaceholderUrl, isValidHttpUrl, relTime, uid } from '../lib/format';
import { CONDITIONS, PLATFORMS, SOURCE_TYPES, SUB_CITIES, type Condition, type Listing, type Platform, type SourceType, type StorageType, type SubCity } from '../types';
import { Notice, PageHeader, VerifyBadge, cx } from '../components/ui';
import { useUi } from '../lib/hooks';
import type { VerifyStatus } from '../types';

function PriceChecker() {
  const { state, now } = useStore();
  const ui = useUi();
  const [show, setShow] = useState<VerifyStatus | 'issues'>('issues');
  const checked = state.listings.filter((l) => l.verification);
  if (!checked.length) return null;
  const count = (st: VerifyStatus) => checked.filter((l) => l.verification!.status === st).length;
  const rows = checked.filter((l) => (show === 'issues' ? l.verification!.status !== 'verified' : l.verification!.status === show))
    .sort((a, b) => +new Date(b.postedAt) - +new Date(a.postedAt)).slice(0, 60);
  const tiles: { st: VerifyStatus; label: string; cls: string }[] = [
    { st: 'verified', label: 'Price checked', cls: 'text-emerald-700' },
    { st: 'price_unclear', label: 'Price unclear', cls: 'text-amber-700' },
    { st: 'price_changed', label: 'Price changed', cls: 'text-blue-700' },
    { st: 'sold', label: 'Marked sold', cls: 'text-rose-700' },
    { st: 'link_dead', label: 'Post gone', cls: 'text-rose-700' },
  ];
  return (
    <div className="card mb-4 p-4">
      <div className="mb-1 font-semibold">Link & price checker</div>
      <div className="mb-3 text-xs text-slate-500">Every live listing is read from its own post. The checker quotes the line the price came from, flags posts with several prices or no price label, re-opens older posts to catch price changes, and hides posts marked sold or deleted. It runs with each scheduled fetch.</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map((t) => (
          <button key={t.st} onClick={() => setShow(t.st)} className={cx('rounded-lg border p-2 text-left', show === t.st ? 'border-royal bg-blue-50' : 'border-slate-200 hover:bg-slate-50')}>
            <div className="text-[11px] text-slate-500">{t.label}</div>
            <div className={cx('text-xl font-bold', t.cls)}>{count(t.st)}</div>
          </button>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600">{show === 'issues' ? 'Listings that need a look' : tiles.find((t) => t.st === show)?.label}</span>
        {show !== 'issues' && <button className="text-royal underline" onClick={() => setShow('issues')}>Show all issues</button>}
      </div>
      <ul className="mt-1 max-h-72 divide-y divide-slate-100 overflow-y-auto">
        {rows.length === 0 && <li className="py-2 text-xs text-slate-500">Nothing here.</li>}
        {rows.map((l) => (
          <li key={l.id}>
            <button className="flex w-full items-start gap-2 py-2 text-left text-xs hover:bg-slate-50" onClick={() => ui.openListing(l.id)}>
              <VerifyBadge v={l.verification} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-slate-800">{l.title}</div>
                <div className="truncate text-slate-500">{l.verification?.priceEvidence ? `"${l.verification.priceEvidence}"` : l.verification?.notes?.[0]} · {l.sellerName} · checked {relTime(l.verification?.checkedAt, now)}</div>
              </div>
              <span className="shrink-0 font-semibold">{l.priceEtb.toLocaleString()} ETB</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SOURCES: { id: string; name: string; platform: Platform; how: string }[] = [
  { id: 'jiji', name: 'Jiji Ethiopia (jiji.com.et)', platform: 'Jiji', how: 'Blocks automated readers with a Cloudflare check, which we do not bypass. Copy an ad into Quick Paste with its link.' },
  { id: 'engocha', name: 'Engocha (engocha.com)', platform: 'Engocha', how: 'Same Cloudflare check as Jiji. Use Quick Paste with the ad link.' },
  { id: 'tg', name: 'Telegram channels', platform: 'Telegram', how: 'Read by the scheduled live fetcher (public channel previews). Edit the channel list in scripts/channels.json.' },
  { id: 'fbm', name: 'Facebook Marketplace & Groups', platform: 'Facebook', how: 'Needs a login and has no public API. Use Quick Paste or manual entry.' },
  { id: 'ig', name: 'Instagram shops', platform: 'Instagram', how: 'Needs a backend with Instagram Graph API access for business accounts.' },
  { id: 'tt', name: 'TikTok shops', platform: 'TikTok', how: 'No suitable public API. Use Quick Paste or manual entry.' },
];

type Draft = {
  title: string; brand: string; model: string; cpu: string; cpuGen: string; ramGb: string; storageGb: string;
  storageType: StorageType; condition: Condition; priceEtb: string; subCity: SubCity | ''; city: string; platform: Platform;
  sourceType: SourceType; sellerName: string; postUrl: string; imageUrl: string; postedAt: string; expectedResaleEtb: string;
  description: string; estimated: string[];
};

const emptyDraft = (): Draft => ({
  title: '', brand: '', model: '', cpu: '', cpuGen: '', ramGb: '8', storageGb: '256', storageType: 'SSD', condition: 'Used - Good',
  priceEtb: '', subCity: '', city: 'Addis Ababa', platform: 'Telegram', sourceType: 'MANUAL', sellerName: '', postUrl: '', imageUrl: '',
  postedAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), expectedResaleEtb: '', description: '', estimated: [],
});

function ListingForm({ draft, setDraft, onSave, saveLabel }: { draft: Draft; setDraft: (d: Draft) => void; onSave: () => void; saveLabel: string }) {
  const F = (k: keyof Draft) => ({
    value: draft[k] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setDraft({ ...draft, [k]: e.target.value }),
  });
  const est = (k: string) => draft.estimated.includes(k) ? <span className="ml-1 rounded bg-violet-100 px-1 text-[9px] font-bold text-violet-700">AI-EST</span> : null;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2"><label className="label">Title</label><input className="input" {...F('title')} placeholder="Lenovo ThinkPad T480 i5 8th 8/256" /></div>
      <div><label className="label">Brand{est('brand')}</label><input className="input" {...F('brand')} /></div>
      <div><label className="label">Model{est('model')}</label><input className="input" {...F('model')} /></div>
      <div><label className="label">CPU{est('cpu')}</label><input className="input" {...F('cpu')} placeholder="Core i5-8350U" /></div>
      <div><label className="label">CPU gen{est('cpuGen')}</label><input className="input" type="number" {...F('cpuGen')} /></div>
      <div><label className="label">RAM (GB){est('ramGb')}</label><input className="input" type="number" {...F('ramGb')} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">Storage GB{est('storageGb')}</label><input className="input" type="number" {...F('storageGb')} /></div>
        <div><label className="label">Type{est('storageType')}</label><select className="input" {...F('storageType')}><option>SSD</option><option>HDD</option><option>eMMC</option></select></div>
      </div>
      <div><label className="label">Price (ETB) *</label><input className="input" type="number" {...F('priceEtb')} /></div>
      <div><label className="label">Condition{est('condition')}</label><select className="input" {...F('condition')}>{CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div><label className="label">Sub-city{est('subCity')}</label><select className="input" {...F('subCity')}><option value="">—</option>{SUB_CITIES.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div><label className="label">City</label><input className="input" {...F('city')} /></div>
      <div><label className="label">Platform</label><select className="input" {...F('platform')}>{PLATFORMS.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div><label className="label">Source type</label><select className="input" {...F('sourceType')}>{SOURCE_TYPES.filter((t) => t !== 'DEMO' && t !== 'LIVE_VERIFIED').map((c) => <option key={c}>{c}</option>)}</select></div>
      <div><label className="label">Seller / channel</label><input className="input" {...F('sellerName')} placeholder="@channelname or shop name" /></div>
      <div><label className="label">Posted at</label><input className="input" type="datetime-local" {...F('postedAt')} /></div>
      <div className="sm:col-span-2"><label className="label">Original post URL (individual post)</label><input className="input" {...F('postUrl')} placeholder="https://t.me/channel/1234 or Jiji ad .html URL" /></div>
      <div className="sm:col-span-2"><label className="label">Image URL</label><input className="input" {...F('imageUrl')} placeholder="https://… (optional)" /></div>
      <div><label className="label">Expected resale (ETB){est('expectedResaleEtb')}</label><input className="input" type="number" {...F('expectedResaleEtb')} placeholder="optional" /></div>
      <div className="sm:col-span-2 lg:col-span-3"><label className="label">Description / raw text</label><textarea className="input" rows={2} {...F('description')} /></div>
      <div className="flex items-end"><button className="btn btn-primary w-full" onClick={onSave}><Plus className="h-4 w-4" /> {saveLabel}</button></div>
    </div>
  );
}

export default function Sources() {
  const { state, addListings, ensureSeller, toast, exportFile, liveFeed, loadLiveFeed, now } = useStore();
  const [scan, setScan] = useState<{ running: boolean; step: number; log: string[] }>({ running: false, step: -1, log: [] });
  const [raw, setRaw] = useState('');
  const [parsing, setParsing] = useState(false);
  const [pasteDraft, setPasteDraft] = useState<Draft | null>(null);
  const [parseNote, setParseNote] = useState('');
  const [manual, setManual] = useState<Draft>(emptyDraft);
  const fileRef = useRef<HTMLInputElement>(null);

  const runScan = async () => {
    setScan({ running: true, step: 0, log: [] });
    const log: string[] = [];
    for (let i = 0; i < SOURCES.length; i++) {
      setScan({ running: true, step: i, log: [...log] });
      await new Promise((r) => setTimeout(r, 450));
      if (SOURCES[i].id === 'tg' && liveFeed.state === 'ok') {
        log.push(`${SOURCES[i].name}: connected through the scheduled fetcher. Last run ${relTime(liveFeed.generatedAt)}, ${liveFeed.count} laptop listings. This button doesn't fetch; the job runs every 5 hours.`);
      } else {
        log.push(`${SOURCES[i].name}: not connected. 0 listings fetched. ${SOURCES[i].how}`);
      }
    }
    log.push('This check fetched nothing itself. Only Telegram has a real connector (the scheduled fetcher); the other sources need a backend or manual input.');
    setScan({ running: false, step: SOURCES.length, log });
  };

  const draftToListing = (d: Draft, fallbackSource: SourceType): Listing | null => {
    const price = Number(d.priceEtb);
    if (!price || price < 1000) { toast('Enter a price in ETB (at least 1,000).', 'error'); return null; }
    let postUrl: string | null = d.postUrl.trim() || null;
    if (postUrl && (!isValidHttpUrl(postUrl) || isPlaceholderUrl(postUrl))) { toast('Post URL must be a real http(s) link.', 'error'); return null; }
    let imageUrl: string | null = d.imageUrl.trim() || null;
    if (imageUrl && !isValidHttpUrl(imageUrl)) { toast('Image URL must start with http(s)://', 'error'); return null; }
    const platform = d.platform;
    const sellerName = d.sellerName.trim() || 'Unknown seller';
    const sellerId = ensureSeller(sellerName, platform);
    const nowIso = new Date().toISOString();
    const brand = d.brand.trim() || 'Unknown';
    const model = d.model.trim() || 'Unknown model';
    return {
      id: uid('l'),
      title: d.title.trim() || `${brand} ${model}`,
      brand, model, cpu: d.cpu.trim() || 'Unknown CPU',
      cpuGen: d.cpuGen ? Number(d.cpuGen) : undefined,
      ramGb: Number(d.ramGb) || 0, storageGb: Number(d.storageGb) || 0, storageType: d.storageType,
      condition: d.condition, priceEtb: price, city: d.city.trim() || 'Addis Ababa', subCity: d.subCity || null,
      platform, sourceType: d.sourceType || fallbackSource, sellerId, sellerName, postUrl, imageUrl,
      description: d.description, postedAt: d.postedAt ? new Date(d.postedAt).toISOString() : nowIso, addedAt: nowIso,
      lastChecked: postUrl ? nowIso : undefined,
      expectedResaleEtb: d.expectedResaleEtb ? Number(d.expectedResaleEtb) : undefined,
      aiEstimatedFields: d.estimated,
    };
  };

  const parse = async () => {
    if (!raw.trim()) return;
    setParsing(true);
    const base = emptyDraft();
    try {
      const ai = await aiParseListing(state.settings, raw).catch((e) => { toast(`Gemini failed, using local parser: ${(e as Error).message}`, 'error'); return null; });
      if (ai) {
        setPasteDraft({
          ...base, sourceType: 'IMPORTED', title: ai.title, brand: ai.brand, model: ai.model, cpu: ai.cpu,
          cpuGen: ai.cpuGen?.toString() ?? '', ramGb: ai.ramGb?.toString() ?? '', storageGb: ai.storageGb?.toString() ?? '',
          storageType: (ai.storageType as StorageType) || 'SSD', condition: (ai.condition as Condition) || 'Used - Good',
          priceEtb: ai.priceEtb?.toString() ?? '', subCity: (SUB_CITIES as readonly string[]).includes(ai.subCity) ? (ai.subCity as SubCity) : '',
          sellerName: ai.sellerName, postUrl: ai.postUrl, description: raw.slice(0, 1000),
          platform: localParseListing(raw).fields.platform ?? 'Other', estimated: ai.estimatedFields,
        });
        setParseNote('Parsed by Gemini. Fields marked AI-EST were inferred, not stated in the text. Check them before saving.');
      } else {
        const p = localParseListing(raw);
        const f = p.fields;
        setPasteDraft({
          ...base, sourceType: 'IMPORTED', title: f.title ?? '', brand: f.brand ?? '', model: f.model ?? '', cpu: f.cpu ?? '',
          cpuGen: f.cpuGen?.toString() ?? '', ramGb: f.ramGb?.toString() ?? '', storageGb: f.storageGb?.toString() ?? '',
          storageType: f.storageType ?? 'SSD', condition: f.condition ?? 'Used - Good', priceEtb: f.priceEtb?.toString() ?? '',
          subCity: f.subCity ?? '', sellerName: f.sellerName ?? '', postUrl: f.postUrl ?? '', platform: f.platform ?? 'Other',
          description: f.description ?? '', estimated: p.estimated,
        });
        setParseNote(`Parsed by the local pattern matcher${hasGemini(state.settings) ? '' : ' (no Gemini key)'}. AI-EST fields are defaults or guesses. ${p.warnings.join(' ')}`);
      }
    } finally {
      setParsing(false);
    }
  };

  const importCsv = async (file: File) => {
    const rows = parseCsv(await file.text());
    const out: Listing[] = [];
    let skipped = 0;
    for (const r of rows) {
      const price = Number(r.priceEtb);
      if (!price || !r.brand) { skipped++; continue; }
      const platform = (PLATFORMS as string[]).includes(r.platform) ? (r.platform as Platform) : 'Other';
      const sellerName = r.sellerName || 'Unknown seller';
      const url = r.postUrl && isValidHttpUrl(r.postUrl) && !isPlaceholderUrl(r.postUrl) ? r.postUrl : null;
      const st = (SOURCE_TYPES as string[]).includes(r.sourceType) ? (r.sourceType as SourceType) : 'IMPORTED';
      out.push({
        id: uid('l'), title: r.title || `${r.brand} ${r.model}`, brand: r.brand, model: r.model || 'Unknown model', cpu: r.cpu || 'Unknown CPU',
        cpuGen: r.cpuGen ? Number(r.cpuGen) : undefined, ramGb: Number(r.ramGb) || 0, storageGb: Number(r.storageGb) || 0,
        storageType: (['SSD', 'HDD', 'eMMC'].includes(r.storageType) ? r.storageType : 'SSD') as StorageType,
        gpu: r.gpu || undefined, screenIn: r.screenIn ? Number(r.screenIn) : undefined,
        condition: (CONDITIONS as string[]).includes(r.condition) ? (r.condition as Condition) : 'Used - Good',
        priceEtb: price, city: r.city || 'Addis Ababa',
        subCity: (SUB_CITIES as readonly string[]).includes(r.subCity) ? (r.subCity as SubCity) : null,
        platform, sourceType: st === 'LIVE_VERIFIED' ? 'IMPORTED' : st, // imported rows are not verified by us
        sellerId: ensureSeller(sellerName, platform), sellerName, postUrl: url, imageUrl: r.imageUrl || null,
        postedAt: r.postedAt && !isNaN(Date.parse(r.postedAt)) ? new Date(r.postedAt).toISOString() : new Date().toISOString(),
        addedAt: new Date().toISOString(), lastChecked: r.lastChecked || undefined,
        expectedResaleEtb: r.expectedResaleEtb ? Number(r.expectedResaleEtb) : undefined, notes: r.notes || undefined,
      });
    }
    addListings(out);
    toast(`Imported ${out.length} listing(s)${skipped ? `, skipped ${skipped} without brand/price` : ''}.`, 'success');
  };

  return (
    <>
      <PageHeader title="Sources and adding" subtitle="Telegram shop channels come in automatically through the live feed. Add listings from anywhere else by pasting posts, importing CSV, or typing them in." />

      <div className="card mb-4 p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <span className={cx('h-2.5 w-2.5 rounded-full', liveFeed.state === 'ok' ? 'bg-emerald-500' : liveFeed.state === 'loading' ? 'animate-pulse bg-blue-500' : 'bg-slate-400')} />
            Live Telegram feed
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => loadLiveFeed()} disabled={liveFeed.state === 'loading'}>Reload latest file</button>
        </div>
        {liveFeed.state === 'ok' ? (
          <>
            <div className="text-sm text-slate-700">
              <b>{liveFeed.count}</b> laptop listings read from public Telegram shop channels. The fetcher last ran <b>{relTime(liveFeed.generatedAt, now)}</b>
              {liveFeed.generatedAt && <> ({new Date(liveFeed.generatedAt).toLocaleString()})</>}. It runs every 5 hours as a scheduled job, and this page reloads its output every 30 minutes while open.
            </div>
            {liveFeed.sources && (
              <div className="mt-2 flex flex-wrap gap-2">
                {liveFeed.sources.map((src) => (
                  <a key={src.channel} href={`https://t.me/s/${src.channel}`} target="_blank" rel="noopener noreferrer"
                    className={cx('chip', src.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-rose-300 bg-rose-50 text-rose-800')}
                    title={src.error ?? `${src.posts} recent posts checked`}>
                    {src.discovered && <span className="mr-1 font-bold" title="Found automatically by the daily shop search">★</span>}
                    @{src.channel}: {src.ok ? `${src.listings} listings${src.skippedNoPrice ? `, ${src.skippedNoPrice} without a price` : ''}` : 'failed'}
                  </a>
                ))}
              </div>
            )}
            <div className="mt-2 text-xs text-slate-500">★ = found automatically. Once a day the scan follows links, @mentions and forwarded posts in the known shops' channels and adds new public channels that have at least 3 priced laptop posts in the last 30 days and are clearly in Ethiopia. Shops that no known channel ever links to, private groups, and shops only on TikTok or Facebook are not found; send their link and they can be added.</div>
            <div className="mt-2 text-xs text-slate-500">Items marked LIVE existed when the fetcher read them. They may have sold since, so confirm with the seller. Jiji, Engocha and Facebook can't be read automatically (bot checks or logins); use Quick Paste with the ad link.</div>
          </>
        ) : (
          <div className="text-sm text-slate-600">{liveFeed.state === 'loading' ? 'Loading…' : liveFeed.error ?? 'Not loaded yet.'} Feed file: <code className="text-xs">{liveFeed.url || state.settings.liveFeedUrl}</code></div>
        )}
      </div>

      <PriceChecker />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold"><Radio className="h-4 w-4 text-royal" /> Source scan simulator</div>
            <button className="btn btn-primary btn-sm" onClick={runScan} disabled={scan.running}><PlayCircle className="h-4 w-4" /> {scan.running ? 'Checking…' : 'Run scan check'}</button>
          </div>
          <Notice tone="blue">The button is a <b>status check</b>, not a scrape. It reports each source's real connector status.</Notice>
          <ul className="mt-3 space-y-2">
            {SOURCES.map((s, i) => (
              <li key={s.id} className="flex items-start gap-3 rounded-lg border border-slate-200 p-2.5">
                <span className={cx('mt-1 h-2.5 w-2.5 shrink-0 rounded-full', scan.running && scan.step === i ? 'animate-pulse bg-royal' : 'bg-slate-300')} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{s.name}</span>
                    {s.id === 'tg' && liveFeed.state === 'ok'
                      ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">CONNECTED · SCHEDULED</span>
                      : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">NOT CONNECTED</span>}
                  </div>
                  <div className="text-xs text-slate-500">{s.how}</div>
                </div>
              </li>
            ))}
          </ul>
          {scan.log.length > 0 && (
            <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-[11px] text-slate-200">{scan.log.join('\n')}</pre>
          )}
        </div>

        <div className="card p-4">
          <div className="mb-3 flex items-center gap-2 font-semibold"><ClipboardPaste className="h-4 w-4 text-royal" /> Quick Paste AI Parser</div>
          <textarea className="input font-mono text-xs" rows={7} value={raw} onChange={(e) => setRaw(e.target.value)}
            placeholder={'Paste a Telegram, Jiji or Facebook post here, e.g.\n\nHP EliteBook 840 G5\nCore i5 8th gen, 8GB RAM, 256GB SSD\nVery clean, Bole\nPrice: 26,500 birr\nhttps://t.me/yourchannel/1234'} />
          <div className="mt-2 flex items-center gap-2">
            <button className="btn btn-primary" onClick={parse} disabled={parsing || !raw.trim()}><Sparkles className="h-4 w-4" /> {parsing ? 'Parsing…' : 'Parse post'}</button>
            <span className="text-xs text-slate-500">{hasGemini(state.settings) ? 'Uses Gemini with structured output.' : 'No Gemini key: uses the local parser.'}</span>
          </div>
        </div>
      </div>

      {pasteDraft && (
        <div className="card mt-4 p-4">
          <div className="mb-2 font-semibold">Review parsed listing</div>
          <div className="mb-3"><Notice tone="blue">{parseNote}</Notice></div>
          <ListingForm draft={pasteDraft} setDraft={setPasteDraft} saveLabel="Save listing" onSave={() => {
            const l = draftToListing(pasteDraft, 'IMPORTED');
            if (l) { addListings([l]); toast('Listing saved', 'success'); setPasteDraft(null); setRaw(''); }
          }} />
        </div>
      )}

      <div className="card mt-4 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold"><FileUp className="h-4 w-4 text-royal" /> CSV import / export</div>
          <div className="flex gap-2">
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ''; }} />
            <button className="btn btn-secondary" onClick={() => fileRef.current?.click()}><FileUp className="h-4 w-4" /> Import CSV</button>
            <button className="btn btn-secondary" onClick={() => exportFile('laptop-listings-template.csv', CSV_COLUMNS.join(',') + '\n', 'text/csv')}>Template</button>
            <button className="btn btn-secondary" onClick={() => exportFile(`laptop-listings-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(state.listings), 'text/csv')}><Download className="h-4 w-4" /> Export all ({state.listings.length})</button>
          </div>
        </div>
        <div className="text-xs text-slate-500">Columns: {CSV_COLUMNS.join(', ')}. Rows need at least brand and priceEtb. Imported rows can't be LIVE_VERIFIED; verify them in the app.</div>
      </div>

      <div className="card mt-4 p-4">
        <div className="mb-3 flex items-center gap-2 font-semibold"><Plus className="h-4 w-4 text-royal" /> Add listing manually</div>
        <ListingForm draft={manual} setDraft={setManual} saveLabel="Add listing" onSave={() => {
          const l = draftToListing(manual, 'MANUAL');
          if (l) { addListings([l]); toast('Listing added', 'success'); setManual(emptyDraft()); }
        }} />
      </div>
    </>
  );
}
