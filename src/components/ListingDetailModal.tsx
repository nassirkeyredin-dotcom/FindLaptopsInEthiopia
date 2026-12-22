import { useState } from 'react';
import { BadgeCheck, Calculator, Copy, ExternalLink, Link2, Share2, Sparkles, Trash2 } from 'lucide-react';
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { confidenceFor, crossPlatform } from '../lib/scoring';
import { copyText, etb, relTime } from '../lib/format';
import { aiDealOpinion, hasGemini } from '../lib/gemini';
import { SOURCE_TYPES, STAGES, type SourceType, type Stage } from '../types';
import { Avatar, FreshBadge, LaptopImage, Modal, Notice, ScoreBadge, SourceBadge, TrustBadge, VerifyBadge } from './ui';

export function PriceRadar({ listingId }: { listingId: string }) {
  const { state } = useStore();
  const l = state.listings.find((x) => x.id === listingId);
  if (!l) return null;
  const rows = crossPlatform(l, state.listings);
  if (rows.length === 0) return <div className="text-sm text-slate-500">No comparable listings.</div>;
  const data = rows.map((r) => ({ platform: `${r.platform} (${r.n})`, median: Math.round(r.median), min: r.min, thisListing: l.priceEtb }));
  return (
    <div>
      {rows.length >= 3 ? (
        <div className="h-64">
          <ResponsiveContainer>
            <RadarChart data={data} outerRadius="70%">
              <PolarGrid />
              <PolarAngleAxis dataKey="platform" tick={{ fontSize: 11 }} />
              <PolarRadiusAxis tick={{ fontSize: 9 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
              <Radar name="Median" dataKey="median" stroke="#2563eb" fill="#2563eb" fillOpacity={0.25} />
              <Radar name="Lowest" dataKey="min" stroke="#10b981" fill="#10b981" fillOpacity={0.15} />
              <Radar name="This listing" dataKey="thisListing" stroke="#e11d48" fill="none" strokeDasharray="4 3" />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => etb(Number(v))} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="mb-2 text-xs text-slate-500">A radar needs 3+ platforms; showing a table instead.</div>
      )}
      <table className="w-full text-xs">
        <thead className="text-left text-slate-500"><tr><th className="py-1">Platform</th><th>Lowest</th><th>Median</th><th>n</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.platform} className="border-t border-slate-100">
              <td className="py-1 font-medium">{r.platform}</td><td>{etb(r.min)}</td><td>{etb(r.median)}</td><td>{r.n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ListingDetailModal({ listingId, onClose }: { listingId: string | null; onClose: () => void }) {
  const { state, updateListing, removeListing, toast, now, ask } = useStore();
  const { byId } = useScored();
  const ui = useUi();
  const s = listingId ? byId.get(listingId) : undefined;
  const [opinion, setOpinion] = useState<{ verdict: string; risks: string[]; questionsForSeller: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (listingId !== lastId) { setLastId(listingId); setOpinion(null); }
  if (!s) return null;
  const l = s.listing;
  const seller = state.sellers.find((x) => x.id === l.sellerId);
  const est = new Set(l.aiEstimatedFields ?? []);
  const E = ({ f }: { f: string }) => (est.has(f) ? <span className="ml-1 rounded bg-violet-100 px-1 text-[9px] font-bold text-violet-700" title="Inferred by AI or heuristics, not stated in the post">AI-EST</span> : null);

  const getOpinion = async () => {
    setLoading(true);
    try {
      const r = await aiDealOpinion(state.settings, s);
      if (r) setOpinion(r);
      else toast('No Gemini key configured. Add one in Settings; local score shown above.', 'error');
    } catch (e) {
      toast(`Gemini error: ${(e as Error).message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const spec: [string, React.ReactNode, string?][] = [
    ['Brand / model', `${l.brand} ${l.model}`, 'model'],
    ['CPU', `${l.cpu}${l.cpuGen ? ` (gen ${l.cpuGen})` : ''}`, 'cpu'],
    ['RAM', `${l.ramGb} GB`, 'ramGb'],
    ['Storage', `${l.storageGb >= 1000 ? l.storageGb / 1000 + ' TB' : l.storageGb + ' GB'} ${l.storageType}`, 'storageGb'],
    ['GPU', l.gpu || 'Integrated / not stated'],
    ['Screen', l.screenIn ? `${l.screenIn}"` : 'Not stated'],
    ['Condition', l.condition, 'condition'],
    ['Location', `${l.subCity ? l.subCity + ', ' : ''}${l.city}`, 'subCity'],
    ['Platform', l.platform],
    ['Posted', `${relTime(l.postedAt, now)} (${new Date(l.postedAt).toLocaleString()})`],
    ['Link last checked', relTime(l.lastChecked, now)],
    ['Expected resale', etb(l.expectedResaleEtb), 'expectedResaleEtb'],
  ];

  return (
    <Modal open onClose={onClose} wide="lg" title={<span className="flex items-center gap-2">{l.title}</span>}>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-5">
        <div className="space-y-3 md:col-span-2">
          <LaptopImage src={l.imageUrl} brand={l.brand} className="aspect-[4/3] w-full rounded-lg" />
          <div className="flex flex-wrap gap-1.5"><SourceBadge type={l.sourceType} />{s.fresh && <FreshBadge />}<VerifyBadge v={l.verification} /></div>
          {(l.priceHistory?.length ?? 0) > 1 && (
            <div className="card space-y-1 p-3 text-xs">
              <div className="font-semibold text-slate-800">Price history</div>
              <ul className="space-y-0.5">
                {l.priceHistory!.map((p, i, a) => (
                  <li key={i} className="flex justify-between">
                    <span className="text-slate-500">{relTime(p.at, now)}</span>
                    <span className={i > 0 && p.priceEtb < a[i - 1].priceEtb ? 'font-semibold text-emerald-600' : i > 0 && p.priceEtb > a[i - 1].priceEtb ? 'font-semibold text-rose-600' : 'text-slate-700'}>{etb(p.priceEtb)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {l.verification && (
            <div className="card space-y-1 p-3 text-xs">
              <div className="flex items-center justify-between"><span className="font-semibold text-slate-800">Link & price check</span><span className="text-slate-400">{relTime(l.verification.checkedAt, now)}</span></div>
              <div>Link: {l.verification.linkOk ? <span className="text-emerald-700">post loaded</span> : <span className="text-rose-700">post not found</span>}</div>
              <div>Price in post: {l.verification.priceInPost ? <b>{etb(l.verification.priceInPost)}</b> : <span className="text-amber-700">not confirmed</span>}
                {l.verification.priceMethod === 'loose' && <span className="text-slate-500"> (no "price" label in post)</span>}</div>
              {l.verification.priceEvidence && <blockquote className="border-l-2 border-slate-300 pl-2 italic text-slate-600">{l.verification.priceEvidence}</blockquote>}
              {l.verification.previousPriceEtb && <div>Earlier price: {etb(l.verification.previousPriceEtb)}</div>}
              {!!l.verification.otherPrices?.length && <div className="text-amber-700">Other prices in the post: {l.verification.otherPrices.map((p) => etb(p)).join(', ')}</div>}
              {l.verification.notes?.map((n, i) => <div key={i} className="text-slate-500">{n}</div>)}
            </div>
          )}
          {l.sourceType === 'DEMO' && <Notice>DEMO record: illustrative sample, not a real offer.</Notice>}
          <div className="text-2xl font-bold">{etb(l.priceEtb)}</div>
          <div className="flex flex-wrap gap-2">
            {l.postUrl ? (
              <a className="btn btn-primary" href={l.postUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" /> Open post</a>
            ) : (
              <span className="btn btn-secondary cursor-not-allowed opacity-60"><ExternalLink className="h-4 w-4" /> No post link</span>
            )}
            <button className="btn btn-secondary" onClick={() => ui.openUpdateLink(l.id)}><Link2 className="h-4 w-4" /> Update link</button>
            <button
              className="btn btn-secondary"
              disabled={!l.postUrl}
              onClick={async () => toast((await copyText(l.postUrl!)) ? 'Link copied' : 'Copy failed: long-press the link to copy', 'success')}
            >
              <Copy className="h-4 w-4" /> Copy link
            </button>
            <button className="btn btn-secondary" disabled={!l.postUrl} onClick={async () => {
              const text = `${l.title}: ${etb(l.priceEtb)} from ${l.sellerName}`;
              try {
                if (navigator.share) { await navigator.share({ title: l.title, text, url: l.postUrl! }); return; }
              } catch (e) { if ((e as Error).name === 'AbortError') return; }
              window.open(`https://t.me/share/url?url=${encodeURIComponent(l.postUrl!)}&text=${encodeURIComponent(text)}`, '_blank', 'noopener');
            }}>
              <Share2 className="h-4 w-4" /> Share
            </button>
          </div>
          {l.postUrl && <div className="break-all text-[11px] text-slate-500">{l.postUrl}</div>}

          <div className="card p-3">
            <div className="mb-2 flex items-center gap-2">
              <Avatar name={l.sellerName} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{l.sellerName}</div>
                {seller && <TrustBadge trust={seller.trust} />}
              </div>
            </div>
            {seller?.notes && <div className="text-xs text-slate-500">{seller.notes}</div>}
          </div>
        </div>

        <div className="space-y-4 md:col-span-3">
          <div className="card p-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">AI Deal Score</div>
              <ScoreBadge score={s.score} label={s.label} />
            </div>
            <p className="mt-1 text-xs text-slate-600">{s.rationale}</p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded bg-slate-50 p-2"><div className="text-slate-500">Market median</div><div className="font-semibold">{s.marketMedian ? etb(s.marketMedian) : '—'}</div></div>
              <div className="rounded bg-slate-50 p-2"><div className="text-slate-500">Sample / confidence</div><div className="font-semibold">{s.sampleSize} · {confidenceFor(s.sampleSize)}</div></div>
              <div className="rounded bg-slate-50 p-2"><div className="text-slate-500">Est. profit</div><div className={s.estProfit >= 0 ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>{s.profitIsEstimate ? '~' : ''}{etb(s.estProfit)}</div></div>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">Score is computed locally from the listings in this app{state.listings.some((x) => x.sourceType === 'DEMO') ? ' (currently includes DEMO data)' : ''}.</p>
            <div className="mt-2">
              <button className="btn btn-secondary btn-sm" onClick={getOpinion} disabled={loading}>
                <Sparkles className="h-3.5 w-3.5" /> {loading ? 'Asking Gemini…' : hasGemini(state.settings) ? 'Get Gemini opinion' : 'Gemini opinion (needs API key)'}
              </button>
            </div>
            {opinion && (
              <div className="mt-2 space-y-1 rounded-lg bg-violet-50 p-2 text-xs text-violet-950">
                <div className="font-medium">{opinion.verdict}</div>
                {opinion.risks.length > 0 && <div><b>Risks:</b> {opinion.risks.join('; ')}</div>}
                {opinion.questionsForSeller.length > 0 && <div><b>Ask the seller:</b> {opinion.questionsForSeller.join(' · ')}</div>}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 text-sm font-semibold">Specs</div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              {spec.map(([k, v, f]) => (
                <div key={k} className="flex justify-between gap-2 border-b border-slate-100 py-1">
                  <dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}{f && <E f={f} />}</dd>
                </div>
              ))}
            </dl>
            {l.description && <p className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-600">{l.description}</p>}
          </div>

          <div>
            <div className="mb-1 text-sm font-semibold">Cross-Platform Price Radar <span className="font-normal text-slate-500">· {l.brand} {l.model}</span></div>
            <PriceRadar listingId={l.id} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Pipeline stage</label>
              <select className="input" value={l.stage ?? ''} onChange={(e) => updateListing(l.id, { stage: (e.target.value || undefined) as Stage | undefined })}>
                <option value="">Not in pipeline</option>
                {STAGES.map((st) => <option key={st}>{st}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Source type</label>
              <select
                className="input"
                value={l.sourceType}
                onChange={(e) => {
                  const v = e.target.value as SourceType;
                  if (v === 'LIVE_VERIFIED' && !l.postUrl) return toast('Add the post link first, then mark it verified.', 'error');
                  updateListing(l.id, { sourceType: v, ...(v === 'LIVE_VERIFIED' ? { lastChecked: new Date().toISOString() } : {}) });
                }}
              >
                {SOURCE_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Your notes</label>
              <textarea className="input" rows={2} value={l.notes ?? ''} onChange={(e) => updateListing(l.id, { notes: e.target.value })} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {l.postUrl && l.sourceType !== 'DEMO' && (
              <button className="btn btn-secondary btn-sm" onClick={() => { updateListing(l.id, { sourceType: 'LIVE_VERIFIED', lastChecked: new Date().toISOString() }); toast('Marked as verified live just now', 'success'); }}>
                <BadgeCheck className="h-3.5 w-3.5" /> I opened it, still live
              </button>
            )}
            <button className="btn btn-secondary btn-sm" onClick={() => { ui.prefillProfit(l.id); onClose(); }}><Calculator className="h-3.5 w-3.5" /> Profit calculator</button>
            <button className="btn btn-ghost btn-sm text-rose-600" onClick={async () => { if (await ask('Delete this listing?')) { removeListing(l.id); onClose(); } }}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
