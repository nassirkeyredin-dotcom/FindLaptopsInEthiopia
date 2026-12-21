import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { Bell, Clock, Layers, PiggyBank, Sparkles, Wallet } from 'lucide-react';
import { CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, ComposedChart } from 'recharts';
import { PREV_VISIT, isNewSinceVisit, useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { priceDrop, sortScored, type Scored } from '../lib/scoring';
import { etb, etbShort, median, relTime } from '../lib/format';
import { budgetRange } from '../lib/defaults';
import { Kpi, PageHeader, ScoreBadge, SourceBadge, FreshBadge, Empty } from '../components/ui';

export function dailyTrend(items: Scored[], days = 14, now = Date.now()) {
  const out: { day: string; median: number | null; min: number | null; count: number }[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const start = new Date(now - d * 86400_000);
    start.setHours(0, 0, 0, 0);
    const end = start.getTime() + 86400_000;
    const prices = items.filter((s) => {
      const t = new Date(s.listing.postedAt).getTime();
      return t >= start.getTime() && t < end && s.listing.condition !== 'For Parts';
    }).map((s) => s.listing.priceEtb);
    out.push({
      day: start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      median: prices.length ? Math.round(median(prices)) : null,
      min: prices.length ? Math.min(...prices) : null,
      count: prices.length,
    });
  }
  return out;
}

function MiniList({ title, items, metric, empty }: { title: string; items: Scored[]; metric: (s: Scored) => ReactNode; empty?: string }) {
  const ui = useUi();
  const { now } = useStore();
  return (
    <div className="card min-w-0 p-4">
      <div className="mb-3 text-sm font-semibold text-slate-900">{title}</div>
      {items.length === 0 ? <div className="text-xs text-slate-500">{empty ?? 'Nothing here yet.'}</div> : (
        <ul className="space-y-2">
          {items.map((s) => (
            <li key={s.listing.id}>
              <button className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left hover:bg-slate-50" onClick={() => ui.openListing(s.listing.id)}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-800">{s.listing.title}</div>
                  <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                    <SourceBadge type={s.listing.sourceType} />{s.fresh && <FreshBadge />}
                    <span>{s.listing.subCity ?? s.listing.city} · {relTime(s.listing.postedAt, now)}</span>
                  </div>
                </div>
                <div className="text-right text-xs">{metric(s)}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { state, now } = useStore();
  const { scoped, market } = useScored();
  const ui = useUi();
  const budgets = state.settings.budgets;

  const k = useMemo(() => {
    const live = scoped.filter((s) => s.listing.condition !== 'For Parts');
    return {
      total: scoped.length,
      fresh: scoped.filter((s) => s.fresh).length,
      excellent: scoped.filter((s) => s.label === 'Excellent').length,
      budgets: budgets.map((b) => ({ ...b, n: scoped.filter((s) => s.listing.priceEtb >= b.min && s.listing.priceEtb < b.max).length })),
      profit: live.filter((s) => s.estProfit > 0 && s.score >= 65).reduce((a, s) => a + s.estProfit, 0),
      alerts: state.alertRules.filter((r) => r.enabled).length,
      trend: dailyTrend(scoped, 14, now),
    };
  }, [scoped, budgets, state.alertRules, now]);

  if (!scoped.length) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Empty title={state.settings.freshWindowHours > 0 ? `No posts in the last ${state.settings.freshWindowHours} hours yet` : 'No listings in scope'}>
          {state.settings.freshWindowHours > 0 ? 'Shops post through the day; the feed refreshes every few hours. Pick "24h" or "All" at the top to see older ones, or check Marketplace Sources.' : "The live feed hasn't loaded any listings yet. Check Marketplace Sources, or turn off \"Addis Ababa only\"."}
        </Empty>
      </>
    );
  }

  const usable = scoped.filter((s) => s.listing.condition !== 'For Parts');
  return (
    <>
      <PageHeader title="Dashboard" subtitle={`${scoped.length} listings posted ${state.settings.freshWindowHours > 0 ? `in the last ${state.settings.freshWindowHours} hours` : 'recently'}${state.settings.addisOnly ? ' in Addis Ababa' : ''}. Deal scores compare against all unsold posts from the last 30 days.`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Total listings" value={k.total} icon={<Layers className="h-4 w-4" />} />
        <Kpi label="Fresh < 5h" value={k.fresh} icon={<Clock className="h-4 w-4" />} tone="emerald" />
        <Kpi label="Excellent deals" value={k.excellent} sub="score ≥ 80" icon={<Sparkles className="h-4 w-4" />} tone="emerald" />
        <Kpi label="Est. profit pool" value={etbShort(k.profit)} sub="Good+ deals, resale estimated" icon={<PiggyBank className="h-4 w-4" />} tone="amber" />
        <Kpi label="Active alerts" value={k.alerts} icon={<Bell className="h-4 w-4" />} tone="rose" />
        <Kpi label="Avg. price" value={etbShort(usable.reduce((a, s) => a + s.listing.priceEtb, 0) / Math.max(1, usable.length))} sub="ETB, excl. for-parts" icon={<Wallet className="h-4 w-4" />} tone="slate" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
        {k.budgets.map((b) => (
          <button key={b.id} className="card p-3 text-left hover:border-royal" onClick={() => ui.go('discover')}>
            <div className="text-xs text-slate-500">Budget</div>
            <div className="text-xs font-medium text-slate-700">{budgetRange(b)}</div>
            <div className="mt-1 text-2xl font-bold text-royal">{b.n}</div>
          </button>
        ))}
      </div>

      <div className="mt-4 card p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-sm font-semibold">Price trend (median asking price per day, last 14 days)</div>
          <div className="text-[11px] text-slate-400">Based on posting date; days with no posts are gaps</div>
        </div>
        <div className="h-64">
          <ResponsiveContainer>
            <ComposedChart data={k.trend} margin={{ left: 8, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => etbShort(v)} width={44} />
              <Tooltip formatter={(v, n) => [n === 'count' ? v : etb(Number(v)), n]} />
              <Area type="monotone" dataKey="min" name="Lowest" stroke="#10b981" fill="#10b98122" connectNulls />
              <Line type="monotone" dataKey="median" name="Median" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <MiniList title={PREV_VISIT ? `New since your last visit (${relTime(new Date(PREV_VISIT).toISOString(), now)})` : 'New since your last visit'}
          items={sortScored(market.filter((s) => isNewSinceVisit(s.listing)), 'score').slice(0, 5)}
          empty={PREV_VISIT ? 'No new posts since you last opened the app.' : 'This is your first visit in this browser. Next time, posts added since now show up here.'}
          metric={(s) => <span className="font-semibold">{etb(s.listing.priceEtb)}</span>} />
        <MiniList title="Price drops" items={market.filter((s) => priceDrop(s.listing).amount > 0).sort((a, b) => priceDrop(b.listing).amount - priceDrop(a.listing).amount).slice(0, 5)}
          empty="No seller has lowered a price yet. Each refresh compares prices with the last one, so drops show up here."
          metric={(s) => <span><span className="font-semibold text-emerald-600">↓ {etb(priceDrop(s.listing).amount)}</span><br /><span className="text-[10px] text-slate-400 line-through">{etb(priceDrop(s.listing).from)}</span></span>} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MiniList title="Best deals" items={sortScored(usable, 'score').slice(0, 5)} metric={(s) => <ScoreBadge score={s.score} label={s.label} size="sm" />} />
        <MiniList title="Fresh < 5h" items={sortScored(scoped.filter((s) => s.fresh), 'newest').slice(0, 5)} metric={(s) => <span className="font-semibold">{etb(s.listing.priceEtb)}</span>} />
        <MiniList title="Cheapest" items={sortScored(usable, 'priceAsc').slice(0, 5)} metric={(s) => <span className="font-semibold">{etb(s.listing.priceEtb)}</span>} />
        <MiniList title="Highest profit" items={sortScored(usable.filter((s) => s.estProfit > 0), 'profit').slice(0, 5)} empty="No listing is priced below its typical market price right now." metric={(s) => <span className="font-semibold text-emerald-600">~{etb(s.estProfit)}</span>} />
      </div>
    </>
  );
}
