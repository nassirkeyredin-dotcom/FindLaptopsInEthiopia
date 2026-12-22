import { useRef, useState } from 'react';
import { Bot, Camera, Send, User } from 'lucide-react';
import { useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { aiAnswer, aiInspectImage, hasGemini, type Inspection } from '../lib/gemini';
import { localNlToFilters } from '../lib/localParse';
import { applyFilters, type Scored } from '../lib/scoring';
import { etb, median, relTime } from '../lib/format';
import { DEFAULT_FILTERS } from './Discover';
import { Notice, PageHeader, cx } from '../components/ui';
import type { Settings } from '../types';

interface Msg { role: 'user' | 'model'; text: string; via?: string; refs?: string[] }

/** Deterministic answer from the listings, used when Gemini isn't configured. */
function localAnswer(q: string, scoped: Scored[], settings: Settings): { text: string; refs: string[] } {
  const { explanation, ...f } = localNlToFilters(q);
  const filtered = applyFilters(scoped, { ...DEFAULT_FILTERS, groupDuplicates: false, ...f, text: f.text && f.text !== q ? f.text : '' }, settings);
  const t = q.toLowerCase();
  const missing: string[] = [];
  if (/battery|bios|lock|warranty|keyboard|screen/.test(t)) missing.push('Battery health, BIOS lock and hardware faults are not recorded in listings; ask the seller and test in person.');
  if (/delivery|warranty|phone|contact/.test(t)) missing.push('Seller contact details are only stored if you added them in Seller Intelligence.');
  const pool = filtered.filter((s) => s.listing.condition !== 'For Parts');
  const demo = pool.filter((s) => s.listing.sourceType === 'DEMO').length;
  const head = `I matched ${pool.length} listing(s) for: ${explanation.join(', ')}.` + (demo ? ` ${demo} of them are DEMO sample data.` : '');
  if (!pool.length) return { text: `${head}\nNothing in the app fits. Try a wider budget, or add listings in Marketplace Sources.${missing.length ? '\n\n' + missing.join(' ') : ''}`, refs: [] };

  let pick: Scored[];
  let body: string;
  if (/how many|count|number of/.test(t)) {
    body = `Count: ${pool.length}. Median price ${etb(median(pool.map((s) => s.listing.priceEtb)))}.`;
    pick = [];
  } else if (/average|median|typical|price of|how much/.test(t)) {
    const ps = pool.map((s) => s.listing.priceEtb);
    body = `Median ${etb(median(ps))}, lowest ${etb(Math.min(...ps))}, highest ${etb(Math.max(...ps))} (n = ${ps.length}).`;
    pick = [...pool].sort((a, b) => a.listing.priceEtb - b.listing.priceEtb).slice(0, 3);
  } else if (/cheap|lowest/.test(t)) {
    pick = [...pool].sort((a, b) => a.listing.priceEtb - b.listing.priceEtb).slice(0, 3);
    body = 'Cheapest matches:';
  } else if (/profit|flip|resell/.test(t)) {
    pick = [...pool].sort((a, b) => b.estProfit - a.estProfit).slice(0, 3);
    body = 'Highest estimated profit (resale values are estimates):';
  } else if (/fresh|new|latest|recent/.test(t)) {
    pick = [...pool].sort((a, b) => +new Date(b.listing.postedAt) - +new Date(a.listing.postedAt)).slice(0, 3);
    body = 'Most recent matches:';
  } else {
    pick = [...pool].sort((a, b) => b.score - a.score).slice(0, 3);
    body = 'Best deal scores:';
  }
  const lines = pick.map((s, i) => `${i + 1}. ${s.listing.title}: ${etb(s.listing.priceEtb)}, score ${s.score} (${s.label}), ${s.listing.subCity ?? s.listing.city}, posted ${relTime(s.listing.postedAt)}, ${s.listing.sourceType}${s.listing.postUrl ? '' : ', no post link'}. ${s.rationale}.`);
  return { text: [head, body, ...lines, ...(missing.length ? ['', ...missing] : [])].join('\n'), refs: pick.map((s) => s.listing.id) };
}

function Chat() {
  const { state, toast } = useStore();
  const { scoped } = useScored();
  const ui = useUi();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const ask = async (q: string) => {
    if (!q.trim() || busy) return;
    const history = msgs.map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: 'user', text: q }]);
    setInput('');
    setBusy(true);
    try {
      let reply: Msg | null = null;
      if (hasGemini(state.settings)) {
        try {
          const text = await aiAnswer(state.settings, q, [...scoped].sort((a, b) => b.score - a.score), history);
          if (text) reply = { role: 'model', text, via: `Gemini · grounded in ${Math.min(80, scoped.length)} of ${scoped.length} listings` };
        } catch (e) {
          toast(`Gemini failed, answering locally: ${(e as Error).message}`, 'error');
        }
      }
      if (!reply) {
        const r = localAnswer(q, scoped, state.settings);
        reply = { role: 'model', text: r.text, refs: r.refs, via: 'Local answer (rule-based, no Gemini)' };
      }
      setMsgs((m) => [...m, reply!]);
    } finally {
      setBusy(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  };

  const suggestions = ['Best ThinkPad under 30k?', 'What is fresh in the last 5 hours?', 'Average price of 16GB laptops', 'Which listings have the highest profit?', 'Cheapest SSD laptop in Bole'];

  return (
    <div className="card flex h-[70vh] flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {msgs.length === 0 && (
          <div className="text-sm text-slate-500">
            Ask about the {scoped.length} listings in scope. Answers only use data in this app and say when something is missing.
            <div className="mt-3 flex flex-wrap gap-2">
              {suggestions.map((s) => <button key={s} className="chip border-slate-300 bg-card hover:border-royal" onClick={() => ask(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cx('flex gap-2', m.role === 'user' && 'flex-row-reverse')}>
            <div className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', m.role === 'user' ? 'bg-royal text-on-accent' : 'bg-navy text-on-accent')}>
              {m.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
            </div>
            <div className={cx('max-w-[80%] rounded-xl px-3 py-2 text-sm', m.role === 'user' ? 'bg-royal text-on-accent' : 'bg-slate-100 text-slate-800')}>
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.refs && m.refs.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.refs.map((id) => <button key={id} className="rounded bg-card px-2 py-0.5 text-[11px] text-royal ring-1 ring-slate-200" onClick={() => ui.openListing(id)}>Open {id}</button>)}
                </div>
              )}
              {m.via && <div className="mt-1 text-[10px] opacity-60">{m.via}</div>}
            </div>
          </div>
        ))}
        {busy && <div className="text-xs text-slate-400">Thinking…</div>}
        <div ref={endRef} />
      </div>
      <div className="flex gap-2 border-t border-slate-200 p-3">
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask(input)} placeholder="Ask about deals, prices, sellers…" />
        <button className="btn btn-primary" onClick={() => ask(input)} disabled={busy}><Send className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

const MANUAL_CHECKLIST = [
  'Check the BIOS for a supervisor password or Computrace / Absolute lock before paying.',
  'Check battery health (Windows: powercfg /batteryreport; macOS: System Information > Power).',
  'Run a keyboard test and check every USB port, the charger and the webcam.',
  'Look for dead pixels on a full white and full black screen.',
  'Check the storage health (CrystalDiskInfo) and that RAM/CPU match the listing (System > About).',
  'Make sure the serial number on the bottom matches the one in the BIOS.',
];

function Inspector() {
  const { state, toast } = useStore();
  const [img, setImg] = useState<{ url: string; b64: string; mime: string } | null>(null);
  const [note, setNote] = useState('');
  const [res, setRes] = useState<Inspection | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = (f: File) => {
    if (f.size > 8 * 1024 * 1024) return toast('Image too large (max 8 MB)', 'error');
    const r = new FileReader();
    r.onload = () => {
      const url = r.result as string;
      setImg({ url, b64: url.split(',')[1], mime: f.type || 'image/jpeg' });
      setRes(null);
    };
    r.readAsDataURL(f);
  };

  const run = async () => {
    if (!img) return;
    setBusy(true);
    try {
      const r = await aiInspectImage(state.settings, img.b64, img.mime, note);
      if (!r) toast('No Gemini key configured. Use the manual checklist below.', 'error');
      setRes(r);
    } catch (e) {
      toast(`Gemini error: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="card space-y-3 p-4">
        <Notice tone="rose"><b>Photos can't verify internal hardware, BIOS locks, or battery health.</b> This only looks for visible wear and damage. Always test the laptop in person.</Notice>
        <label className="flex aspect-video cursor-pointer items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 hover:border-royal">
          {img ? <img src={img.url} className="h-full w-full object-contain" alt="Uploaded laptop" /> : <span className="flex flex-col items-center text-sm text-slate-500"><Camera className="mb-1 h-8 w-8" />Upload a photo of the laptop</span>}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note, e.g. 'seller says the hinge was replaced'" />
        <button className="btn btn-primary w-full" disabled={!img || busy} onClick={run}>{busy ? 'Inspecting…' : hasGemini(state.settings) ? 'Inspect with Gemini' : 'Inspect (needs Gemini key)'}</button>
      </div>
      <div className="space-y-4">
        {res && (
          <div className="card space-y-2 p-4 text-sm">
            <div className="flex items-center justify-between"><div className="font-semibold">Visible condition</div><span className="text-xs text-slate-500">Confidence: {res.confidence}</span></div>
            <p>{res.overall}</p>
            {res.visibleIssues.length > 0 && <div><div className="text-xs font-semibold text-rose-700">Visible issues</div><ul className="list-disc pl-5 text-xs">{res.visibleIssues.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {res.positives.length > 0 && <div><div className="text-xs font-semibold text-emerald-700">Looks good</div><ul className="list-disc pl-5 text-xs">{res.positives.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {res.checklist.length > 0 && <div><div className="text-xs font-semibold">Check in person</div><ul className="list-disc pl-5 text-xs">{res.checklist.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          </div>
        )}
        <div className="card p-4">
          <div className="mb-2 text-sm font-semibold">In-person inspection checklist (always applies)</div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">{MANUAL_CHECKLIST.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </div>
    </div>
  );
}

export default function Assistant() {
  const { state } = useStore();
  const [tab, setTab] = useState<'chat' | 'inspect'>('chat');
  return (
    <>
      <PageHeader title="Ask AI" subtitle={hasGemini(state.settings) ? 'Gemini answers from the listings in this app only.' : 'No Gemini key: answers come from local rules over your listings. Add a key in Settings for free-form answers.'} />
      <div className="mb-4 flex gap-2">
        <button className={cx('btn', tab === 'chat' ? 'btn-primary' : 'btn-secondary')} onClick={() => setTab('chat')}><Bot className="h-4 w-4" /> Buying Q&amp;A</button>
        <button className={cx('btn', tab === 'inspect' ? 'btn-primary' : 'btn-secondary')} onClick={() => setTab('inspect')}><Camera className="h-4 w-4" /> Condition Inspection</button>
      </div>
      {tab === 'chat' ? <Chat /> : <Inspector />}
    </>
  );
}
