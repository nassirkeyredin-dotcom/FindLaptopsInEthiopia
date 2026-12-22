import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { etb, relTime, uid } from '../lib/format';
import { median } from '../lib/format';
import { PLATFORMS, TRUST_TAGS, type Platform, type TrustTag } from '../types';
import { Avatar, Empty, PageHeader, SourceBadge, TrustBadge, cx } from '../components/ui';

export default function Sellers() {
  const { state, upsertSeller, toast } = useStore();
  const { all } = useScored();
  const ui = useUi();
  const [sel, setSel] = useState<string | null>(state.sellers[0]?.id ?? null);
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const [newName, setNewName] = useState('');
  const [trustFilter, setTrustFilter] = useState<TrustTag | ''>('');

  const sellers = state.sellers
    .filter((s) => (!q || s.name.toLowerCase().includes(q.toLowerCase())) && (!trustFilter || s.trust === trustFilter))
    .map((s) => ({ s, listings: all.filter((x) => x.listing.sellerId === s.id) }))
    .sort((a, b) => b.listings.length - a.listings.length);
  const cur = state.sellers.find((s) => s.id === sel);
  const curListings = all.filter((x) => x.listing.sellerId === sel);

  return (
    <>
      <PageHeader title="Sellers" subtitle="Tag sellers and channels by trust, keep notes and a history. Trust tags feed into deal scores (Avoid: −25, Trusted: +6)."
        actions={
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const name = newName.trim();
            if (!name) return;
            const id = uid('seller');
            upsertSeller({ id, name, platform: 'Telegram', trust: 'New Seller', notes: '', history: [{ date: new Date().toISOString(), text: 'Added manually.' }] });
            setSel(id); setNewName('');
          }}>
            <input className="input w-56" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New seller or @channel" />
            <button className="btn btn-primary" type="submit" disabled={!newName.trim()}><Plus className="h-4 w-4" /> Add seller</button>
          </form>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="card min-w-0 p-3 lg:col-span-2">
          <div className="mb-2 flex gap-2">
            <input className="input min-w-0" placeholder="Search sellers…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input w-auto max-w-[42%] shrink-0" value={trustFilter} onChange={(e) => setTrustFilter(e.target.value as TrustTag | '')}>
              <option value="">All tags</option>{TRUST_TAGS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <ul className="space-y-1 lg:max-h-[calc(100vh-15rem)] lg:overflow-y-auto">
            {sellers.map(({ s, listings }) => (
              <li key={s.id}>
                <button onClick={() => setSel(s.id)} className={cx('flex w-full items-center gap-2 rounded-lg p-2 text-left', sel === s.id ? 'bg-surface ring-1 ring-slate-300' : 'hover:bg-slate-50')}>
                  <Avatar name={s.name} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{s.name}</div>
                    <div className="text-[11px] text-slate-500">{s.platform} · {listings.length} listing(s)</div>
                  </div>
                  <TrustBadge trust={s.trust} />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-3">
          {!cur ? <Empty title="Select a seller" /> : (
            <div className="card space-y-4 p-4">
              <div className="flex items-center gap-3">
                <Avatar name={cur.name} size={44} />
                <div className="min-w-0 flex-1">
                  <input className="input text-base font-semibold" value={cur.name} onChange={(e) => upsertSeller({ ...cur, name: e.target.value })} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><label className="label">Trust tag</label>
                  <select className="input" value={cur.trust} onChange={(e) => upsertSeller({
                    ...cur, trust: e.target.value as TrustTag, autoTrust: false,
                    history: [{ date: new Date().toISOString(), text: `Trust changed from ${cur.trust} to ${e.target.value}.` }, ...cur.history],
                  })}>{TRUST_TAGS.map((t) => <option key={t}>{t}</option>)}</select>
                  {cur.autoTrust && <p className="mt-1 text-[11px] text-slate-500">Set automatically: shops with 8+ recent posts are “Regular”. Pick a tag to set your own.</p>}</div>
                <div><label className="label">Platform</label>
                  <select className="input" value={cur.platform} onChange={(e) => upsertSeller({ ...cur, platform: e.target.value as Platform })}>{PLATFORMS.map((t) => <option key={t}>{t}</option>)}</select></div>
                <div><label className="label">Phone / handle</label>
                  <input className="input" value={cur.phone ?? ''} onChange={(e) => upsertSeller({ ...cur, phone: e.target.value })} placeholder="09… or @handle" /></div>
              </div>
              <div><label className="label">Notes</label>
                <textarea className="input" rows={3} value={cur.notes} onChange={(e) => upsertSeller({ ...cur, notes: e.target.value })} placeholder="e.g. Shop near Bole Medhanialem, lets you test before paying" /></div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded bg-slate-50 p-2"><div className="text-slate-500">Listings</div><div className="text-lg font-bold">{curListings.length}</div></div>
                <div className="rounded bg-slate-50 p-2"><div className="text-slate-500">Median price</div><div className="font-bold">{etb(median(curListings.map((x) => x.listing.priceEtb)))}</div></div>
                <div className="rounded bg-slate-50 p-2"><div className="text-slate-500">Avg deal score</div><div className="text-lg font-bold">{curListings.length ? Math.round(curListings.reduce((a, x) => a + x.score, 0) / curListings.length) : '—'}</div></div>
              </div>

              <div>
                <div className="mb-1 text-sm font-semibold">History</div>
                <div className="mb-2 flex gap-2">
                  <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add an entry, e.g. 'Met at Megenagna, laptop matched photos'" />
                  <button className="btn btn-secondary" onClick={() => {
                    if (!note.trim()) return;
                    upsertSeller({ ...cur, history: [{ date: new Date().toISOString(), text: note.trim() }, ...cur.history] });
                    setNote(''); toast('History entry added', 'success');
                  }}>Add</button>
                </div>
                <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
                  {cur.history.map((h, i) => <li key={i} className="flex gap-2"><span className="w-20 shrink-0 text-slate-400">{relTime(h.date)}</span><span>{h.text}</span></li>)}
                </ul>
              </div>

              <div>
                <div className="mb-1 text-sm font-semibold">Listings from this seller</div>
                <ul className="space-y-1">
                  {curListings.map((x) => (
                    <li key={x.listing.id}>
                      <button className="flex w-full items-center justify-between gap-2 rounded p-1.5 text-left text-xs hover:bg-slate-50" onClick={() => ui.openListing(x.listing.id)}>
                        <span className="truncate">{x.listing.title}</span>
                        <span className="flex shrink-0 items-center gap-2"><SourceBadge type={x.listing.sourceType} />{etb(x.listing.priceEtb)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
