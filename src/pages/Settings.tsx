import { useRef, useState } from 'react';
import { Download, KeyRound, Plus, RefreshCw, Trash2, Upload, Wrench } from 'lucide-react';
import { repairState, STORAGE_KEY, useStore, DEFAULT_SETTINGS } from '../lib/store';
import { hasGemini, resolveApiKey, testConnection } from '../lib/gemini';
import { uid } from '../lib/format';
import { Notice, PageHeader, Toggle, cx } from '../components/ui';

const SCHEMA_SQL = `-- Optional Supabase (Postgres) schema. Not used by this version, which stores everything in localStorage.
create table sellers (
  id text primary key, name text not null, platform text not null,
  handle text, phone text,
  trust text not null check (trust in ('Trusted','Regular Seller','New Seller','Needs Verification','Avoid')),
  notes text default '', history jsonb default '[]'
);
create table listings (
  id text primary key, title text not null, brand text not null, model text not null,
  cpu text, cpu_gen int, ram_gb int, storage_gb int, storage_type text, gpu text, screen_in numeric,
  condition text not null, price_etb int not null check (price_etb > 0),
  city text not null default 'Addis Ababa', sub_city text,
  platform text not null,
  source_type text not null check (source_type in ('LIVE_VERIFIED','WEB_SNIPPET','IMPORTED','MANUAL','DEMO')),
  seller_id text references sellers(id), post_url text, image_url text, description text,
  posted_at timestamptz not null, added_at timestamptz not null default now(), last_checked timestamptz,
  expected_resale_etb int, ai_estimated_fields text[] default '{}',
  saved boolean default false, stage text, notes text
);
create index on listings (posted_at desc);
create index on listings (brand, model);
create table alert_rules (
  id text primary key, name text not null, enabled boolean default true,
  max_price_etb int, min_ram_gb int, brand text, sub_city text, min_score int,
  fresh_only boolean default true, created_at timestamptz default now()
);
create table notifications (
  id text primary key, rule_id text references alert_rules(id) on delete set null,
  listing_id text references listings(id) on delete cascade,
  message text not null, created_at timestamptz default now(), read boolean default false
);
-- Enable Row Level Security and add per-user policies (user_id uuid column) before going multi-user.`;

const FIREBASE_NOTES = `Firestore layout (optional):
/users/{uid}/listings/{listingId}   -> Listing document (same fields as src/types.ts)
/users/{uid}/sellers/{sellerId}
/users/{uid}/alertRules/{ruleId}
/users/{uid}/notifications/{id}
Security rules: allow read, write: if request.auth.uid == uid;
Scheduled scraping/alerts would run in a Cloud Function (onSchedule "every 5 hours"),
writing LIVE_VERIFIED only after fetching the post URL and confirming it responds.`;

export default function SettingsPage() {
  const { state, updateSettings, replaceState, resetAll, toast, ask, exportFile, loadDemo, loadLiveFeed } = useStore();
  const s = state.settings;
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [repairLog, setRepairLog] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const key = resolveApiKey(s);
  const demoCount = state.listings.filter((l) => l.sourceType === 'DEMO').length;
  let sizeKb = 0;
  try { sizeKb = Math.round((localStorage.getItem(STORAGE_KEY)?.length ?? 0) / 1024); } catch { /* storage unavailable */ }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="card space-y-3 p-4">
          <div className="font-semibold">Budgets (ETB)</div>
          {s.budgets.map((b, i) => (
            <div key={b.id} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
              <input className="input" value={b.label} onChange={(e) => updateSettings({ budgets: s.budgets.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <input className="input" type="number" value={b.min} onChange={(e) => updateSettings({ budgets: s.budgets.map((x, j) => (j === i ? { ...x, min: +e.target.value } : x)) })} />
              <input className="input" type="number" value={b.max} onChange={(e) => updateSettings({ budgets: s.budgets.map((x, j) => (j === i ? { ...x, max: +e.target.value } : x)) })} />
              <button className="btn btn-ghost text-rose-600" disabled={s.budgets.length <= 1} onClick={() => updateSettings({ budgets: s.budgets.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          {s.budgets.some((b) => b.min >= b.max) && <div className="text-xs text-rose-600">A budget's min must be below its max.</div>}
          <div className="text-[11px] text-slate-400">Columns: name, min ETB, max ETB. Use 100000000 as max for "and over". A price equal to a max goes into the next tier (15,000 counts as 15k–20k).</div>
          <div className="flex gap-2">
            <button className="btn btn-secondary" onClick={() => updateSettings({ budgets: [...s.budgets, { id: uid('b'), label: `Budget ${s.budgets.length + 1}`, min: 50000, max: 80000 }] })}><Plus className="h-4 w-4" /> Add budget</button>
            <button className="btn btn-ghost" onClick={() => updateSettings({ budgets: DEFAULT_SETTINGS.budgets })}>Restore defaults</button>
          </div>
          <hr className="border-slate-200" />
          <Toggle checked={s.addisOnly} onChange={(v) => updateSettings({ addisOnly: v })} label="Addis Ababa only (default)" />
          <div className="max-w-xs"><label className="label">Show only posts from the last … hours (0 = all)</label>
            <input className="input" type="number" min={0} value={s.freshWindowHours} onChange={(e) => updateSettings({ freshWindowHours: Math.max(0, +e.target.value) })} /></div>
          <div className="max-w-xs"><label className="label">Default transport cost (ETB), used in profit estimates</label>
            <input className="input" type="number" value={s.transportDefaultEtb} onChange={(e) => updateSettings({ transportDefaultEtb: Math.max(0, +e.target.value) })} /></div>
        </div>

        <div className="card space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4" /> Gemini API</div>
            <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', hasGemini(s) ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800')}>
              {key.source === 'environment' ? 'Key from environment' : key.source === 'settings' ? 'Key from this browser' : 'Not configured: local fallbacks'}
            </span>
          </div>
          <div className="text-xs text-slate-500">In Google AI Studio the key is provided through the environment. Locally, put GEMINI_API_KEY in .env.local. You can also paste a key here; it is saved only in this browser's localStorage, so don't do this on a shared computer.</div>
          <input className="input" type="password" value={s.geminiApiKey} onChange={(e) => updateSettings({ geminiApiKey: e.target.value })} placeholder="Optional browser key override" />
          <div><label className="label">Model</label><input className="input" value={s.geminiModel} onChange={(e) => updateSettings({ geminiModel: e.target.value })} />
            <div className="mt-0.5 text-[10px] text-slate-400">Default "gemini-flash-latest". Change it if your key needs a specific model id.</div></div>
          <div className="flex items-center gap-2">
            <button className="btn btn-secondary" disabled={testing || !hasGemini(s)} onClick={async () => {
              setTesting(true); setStatus('');
              try { setStatus(await testConnection(s)); } catch (e) { setStatus(`Failed: ${(e as Error).message}`); } finally { setTesting(false); }
            }}>{testing ? 'Testing…' : 'Test connection'}</button>
            {status && <span className={cx('text-xs', status === 'Connected' ? 'text-emerald-600' : 'text-rose-600')}>{status}</span>}
          </div>
          <hr className="border-slate-200" />
          <div className="font-semibold">Backend connector</div>
          <Notice>Telegram shop channels are read by a scheduled job (GitHub Actions, every 5 hours) that writes the live feed file. There is no other backend: Jiji/Facebook aren't fetched, alerts only run while the app is open, and Telegram/email delivery isn't wired up.</Notice>
          <div><label className="label">Live feed file URL</label>
            <div className="flex gap-2">
              <input className="input" value={s.liveFeedUrl} onChange={(e) => updateSettings({ liveFeedUrl: e.target.value })} />
              <button className="btn btn-secondary" onClick={() => loadLiveFeed()}>Load</button>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">Default ./live-listings.json, written by the scheduled Telegram fetcher. Can also point at the raw GitHub URL of that file.</div></div>
          <div><label className="label">Backend URL (reserved for a future scheduler)</label><input className="input" value={s.backendUrl} onChange={(e) => updateSettings({ backendUrl: e.target.value })} placeholder="https://your-backend.example" /></div>
        </div>

        <div className="card space-y-3 p-4">
          <div className="font-semibold">Data (localStorage)</div>
          <div className="text-xs text-slate-500">{state.listings.length} listings ({demoCount} DEMO), {state.sellers.length} sellers, about {sizeKb} KB stored.</div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-secondary" onClick={() => exportFile(`eldf-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(state, null, 2), 'application/json')}><Download className="h-4 w-4" /> Export backup</button>
            <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (!f) return;
              try { const { state: ns, fixes } = repairState(JSON.parse(await f.text())); replaceState(ns); toast(`Backup restored${fixes.length ? ` with ${fixes.length} fix(es)` : ''}`, 'success'); }
              catch { toast('That file is not a valid backup', 'error'); }
            }} />
            <button className="btn btn-secondary" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Restore backup</button>
            <button className="btn btn-secondary" onClick={() => { const { state: ns, fixes } = repairState(JSON.parse(JSON.stringify(state))); replaceState(ns); setRepairLog(fixes.length ? fixes : ['No problems found.']); }}><Wrench className="h-4 w-4" /> Repair data</button>
          </div>
          {repairLog && <ul className="list-disc pl-5 text-xs text-slate-600">{repairLog.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          <hr className="border-slate-200" />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-secondary" disabled={!demoCount} onClick={async () => {
              if (!(await ask(`Remove all ${demoCount} DEMO listings and DEMO sellers?`))) return;
              replaceState({ ...state, listings: state.listings.filter((l) => l.sourceType !== 'DEMO'), sellers: state.sellers.filter((x) => !x.id.startsWith('demo-seller')) });
              toast('DEMO data removed', 'success');
            }}><Trash2 className="h-4 w-4" /> Remove DEMO data</button>
            <button className="btn btn-secondary" onClick={() => { loadDemo(); toast('DEMO sample listings added. They are marked DEMO everywhere.', 'success'); }}><RefreshCw className="h-4 w-4" /> Load DEMO sample</button>
            <button className="btn btn-danger" onClick={async () => { if (await ask('Reset everything? This deletes all your listings, sellers, rules and settings in this browser.')) { resetAll(); toast('App reset'); } }}>Reset all data</button>
          </div>
        </div>

        <div className="card space-y-3 p-4">
          <div className="font-semibold">Docs: optional cloud database</div>
          <div className="text-xs text-slate-500">This version keeps data in the browser. To sync across devices or run scheduled checks, move to Supabase or Firebase. Schema notes (also in docs/DATA_SCHEMA.md):</div>
          <details><summary className="cursor-pointer text-sm font-medium text-royal">Supabase SQL</summary>
            <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-200">{SCHEMA_SQL}</pre></details>
          <details><summary className="cursor-pointer text-sm font-medium text-royal">Firebase / Firestore</summary>
            <pre className="mt-2 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-[11px] text-slate-200">{FIREBASE_NOTES}</pre></details>
        </div>
      </div>
    </>
  );
}
