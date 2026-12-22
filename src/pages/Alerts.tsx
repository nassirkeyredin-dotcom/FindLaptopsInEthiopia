import { useState } from 'react';
import { useFreshCheck } from '../lib/freshCheck';
import { BellRing, Check, Mail, Plus, Send, Trash2 } from 'lucide-react';
import { useStore } from '../lib/store';
import { useUi } from '../lib/hooks';
import { etb, relTime, uid } from '../lib/format';
import { KNOWN_BRANDS } from '../lib/localParse';
import { SUB_CITIES, type AlertRule, type SubCity } from '../types';
import { Notice, PageHeader, Toggle, cx } from '../components/ui';

const emptyRule = (): AlertRule => ({ id: uid('rule'), name: '', enabled: true, freshOnly: true, createdAt: new Date().toISOString(), subCity: '' });

export default function Alerts() {
  const { state, setAlertRules, setNotifications, updateSettings, toast, now } = useStore();
  const ui = useUi();
  const run = useFreshCheck(false);
  const [draft, setDraft] = useState<AlertRule>(emptyRule);
  const s = state.settings;
  const unread = state.notifications.filter((n) => !n.read).length;

  return (
    <>
      <PageHeader title="Alerts" subtitle="Rules are checked against listings in the app every 5 hours while this tab is open, and whenever you press the button."
        actions={<button className="btn btn-primary" onClick={() => { const n = run(true); toast(n ? `${n} new match(es)` : 'No new matches', n ? 'success' : 'info'); }}>
          <BellRing className="h-4 w-4" /> Run 5-hour fresh check now
        </button>} />
      <div className="mb-4"><Notice>There is no background scheduler: checks only run while the app is open, and only over listings already in the app. Last check: <b>{relTime(s.lastFreshCheck, now)}</b>.</Notice></div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="card p-4">
            <div className="mb-3 font-semibold">New alert rule</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3"><label className="label">Name</label><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. 16GB laptops under 35k in Bole" /></div>
              <div><label className="label">Max price (ETB)</label><input className="input" type="number" value={draft.maxPriceEtb ?? ''} onChange={(e) => setDraft({ ...draft, maxPriceEtb: e.target.value ? +e.target.value : undefined })} /></div>
              <div><label className="label">Min RAM (GB)</label><input className="input" type="number" value={draft.minRamGb ?? ''} onChange={(e) => setDraft({ ...draft, minRamGb: e.target.value ? +e.target.value : undefined })} /></div>
              <div><label className="label">Min deal score</label><input className="input" type="number" value={draft.minScore ?? ''} onChange={(e) => setDraft({ ...draft, minScore: e.target.value ? +e.target.value : undefined })} /></div>
              <div><label className="label">Brand</label><select className="input" value={draft.brand ?? ''} onChange={(e) => setDraft({ ...draft, brand: e.target.value || undefined })}><option value="">Any</option>{KNOWN_BRANDS.map((b) => <option key={b}>{b}</option>)}</select></div>
              <div><label className="label">Sub-city</label><select className="input" value={draft.subCity ?? ''} onChange={(e) => setDraft({ ...draft, subCity: e.target.value as SubCity | '' })}><option value="">Any</option>{SUB_CITIES.map((b) => <option key={b}>{b}</option>)}</select></div>
              <div className="flex items-end pb-2"><Toggle checked={draft.freshOnly} onChange={(v) => setDraft({ ...draft, freshOnly: v })} label="Fresh < 5h only" /></div>
            </div>
            <button className="btn btn-primary mt-3" onClick={() => {
              if (!draft.name.trim()) return toast('Give the rule a name', 'error');
              setAlertRules([draft, ...state.alertRules]); setDraft(emptyRule()); toast('Rule added', 'success');
            }}><Plus className="h-4 w-4" /> Add rule</button>
          </div>

          <div className="card divide-y divide-slate-100">
            {state.alertRules.length === 0 && <div className="p-4 text-sm text-slate-500">No rules yet.</div>}
            {state.alertRules.map((r) => (
              <div key={r.id} className="flex items-center gap-3 p-3">
                <Toggle checked={r.enabled} onChange={(v) => setAlertRules(state.alertRules.map((x) => (x.id === r.id ? { ...x, enabled: v } : x)))} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{r.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {[r.brand, r.maxPriceEtb && `≤ ${etb(r.maxPriceEtb)}`, r.minRamGb && `≥ ${r.minRamGb}GB`, r.subCity, r.minScore && `score ≥ ${r.minScore}`, r.freshOnly && 'fresh < 5h'].filter(Boolean).join(' · ') || 'Matches everything'}
                  </div>
                </div>
                <button className="btn btn-ghost btn-sm text-rose-600" onClick={() => setAlertRules(state.alertRules.filter((x) => x.id !== r.id))}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>

          <div className="card p-4">
            <div className="mb-1 font-semibold">Delivery channels</div>
            <div className="mb-3 text-xs text-slate-500">Placeholders. Sending Telegram or email messages needs a backend so tokens are not exposed in the browser. Nothing is sent from this version.</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label">Telegram bot token</label><input className="input" type="password" value={s.telegramBotToken} onChange={(e) => updateSettings({ telegramBotToken: e.target.value })} placeholder="123456:ABC…" /></div>
              <div><label className="label">Telegram chat ID</label><input className="input" value={s.telegramChatId} onChange={(e) => updateSettings({ telegramChatId: e.target.value })} /></div>
              <div><label className="label">Alert email</label><input className="input" type="email" value={s.alertEmail} onChange={(e) => updateSettings({ alertEmail: e.target.value })} /></div>
              <div className="flex items-end gap-2">
                <button className="btn btn-secondary" disabled title="Needs a backend"><Send className="h-4 w-4" /> Test Telegram</button>
                <button className="btn btn-secondary" disabled title="Needs a backend"><Mail className="h-4 w-4" /> Test email</button>
              </div>
            </div>
            {'Notification' in window && Notification.permission !== 'granted' && (
              <button className="btn btn-ghost mt-3 text-royal" onClick={() => { Promise.resolve().then(() => Notification.requestPermission()).catch(() => toast('Browser notifications are blocked here', 'error')); }}>Enable browser notifications for manual checks</button>
            )}
          </div>
        </div>

        <div className="card flex max-h-[80vh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 p-3">
            <div className="font-semibold">In-app notifications {unread > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[11px] text-white">{unread}</span>}</div>
            <div className="flex gap-1">
              <button className="btn btn-ghost btn-sm" onClick={() => setNotifications(state.notifications.map((n) => ({ ...n, read: true })))}><Check className="h-3.5 w-3.5" /> Read all</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setNotifications([])}>Clear</button>
            </div>
          </div>
          <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {state.notifications.length === 0 && <li className="p-4 text-sm text-slate-500">No notifications yet.</li>}
            {state.notifications.map((n) => (
              <li key={n.id}>
                <button className={cx('w-full p-3 text-left text-xs hover:bg-slate-50', !n.read && 'bg-blue-50/60')} onClick={() => {
                  setNotifications(state.notifications.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                  if (n.listingId && state.listings.some((l) => l.id === n.listingId)) ui.openListing(n.listingId);
                }}>
                  <div className={cx(!n.read && 'font-semibold')}>{n.message}</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">{relTime(n.createdAt, now)}</div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
