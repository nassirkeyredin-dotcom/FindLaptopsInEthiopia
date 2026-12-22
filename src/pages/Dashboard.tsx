import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { ArrowRight, ExternalLink, TrendingDown } from 'lucide-react';
import { CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, ComposedChart } from 'recharts';
import { PREV_VISIT, isNewSinceVisit, useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { priceDrop, sortScored, type Scored } from '../lib/scoring';
import { etb, etbShort, median, relTime } from '../lib/format';
import { budgetRange } from '../lib/defaults';
import { Kpi, ScoreBadge, SourceBadge, FreshBadge, LaptopImage, VerifyBadge, cx } from '../components/ui';
import { FairPrice } from '../components/FairPrice';
import { ScanPanel } from '../components/ScanPanel';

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

function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0', className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-slate-900 pb-2">
        <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
        {aside && <div className="text-xs text-slate-500">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

function Row({ s, metric, n }: { s: Scored; metric: ReactNode; n?: number }) {
  const ui = useUi();
  const { now } = useStore();
  return (
    <li>
      <button className="group flex w-full items-start gap-3 border-b border-slate-200 py-3 text-left" onClick={() => ui.openListing(s.listing.id)}>
        {n != null && <span className="num w-7 shrink-0 font-display text-2xl font-semibold leading-none text-slate-300 transition-colors group-hover:text-royal">{n}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-slate-900 decoration-royal decoration-2 underline-offset-4 group-hover:underline">{s.listing.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
            {s.fresh && <FreshBadge />}
            <span>{s.listing.sellerName}</span><span className="text-slate-300">/</span>
            <span>{s.listing.subCity ?? s.listing.city}</span><span className="text-slate-300">/</span>
            <span>{relTime(s.listing.postedAt, now)}</span>
          </span>
        </span>
        <span className="num shrink-0 text-right text-sm">{metric}</span>
      </button>
    </li>
  );
}

function RuledList({ items, metric, empty, numbered }: { items: Scored[]; metric: (s: Scored) => ReactNode; empty: string; numbered?: boolean }) {
  if (!items.length) return <p className="py-3 text-sm text-slate-500">{empty}</p>;
  return <ul className="-mt-3">{items.map((s, i) => <Row key={s.listing.id} s={s} metric={metric(s)} n={numbered ? i + 1 : undefined} />)}</ul>;
}

function Lead({ s, earlier }: { s: Scored; earlier: boolean }) {
  const ui = useUi();
  const { now } = useStore();
  const l = s.listing;
  const drop = priceDrop(l);
  return (
    <article className="group grid gap-5 md:grid-cols-[1.15fr_1fr] md:gap-7">
      <button className="relative aspect-[4/3] overflow-hidden rounded-md bg-surface" onClick={() => ui.openListing(l.id)} aria-label={`Open ${l.title}`}>
        <LaptopImage src={l.imageUrl} brand={l.brand} className="h-full w-full transition-transform duration-700 ease-out group-hover:scale-[1.03]" />
        <span className="absolute left-3 top-3 flex gap-1"><SourceBadge type={l.sourceType} />{s.fresh && <FreshBadge />}<VerifyBadge v={l.verification} /></span>
      </button>
      <div className="flex min-w-0 flex-col">
        <div className="kicker !text-royal">{earlier ? 'Best of the last 3 days' : 'Deal of the day'}</div>
        <h2 className="mt-2 font-display text-[28px] font-semibold leading-[1.08] tracking-tight text-slate-900 sm:text-[34px]">
          <button className="text-left decoration-royal decoration-[3px] underline-offset-[6px] hover:underline" onClick={() => ui.openListing(l.id)}>{l.title}</button>
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600">{s.rationale}</p>
        <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-2 border-y border-slate-200 py-3">
          <div>
            <div className="kicker">Asking</div>
            <div className="num font-display text-4xl font-semibold leading-none tracking-tight text-slate-900">{etb(l.priceEtb)}</div>
          </div>
          {s.marketMedian > 0 && s.sampleSize > 1 && (
            <div className="pb-0.5 text-sm text-slate-500">
              usual <span className="num font-medium text-slate-700">{etb(s.marketMedian)}</span>
              <span className="text-slate-400"> · {s.sampleSize} posts</span>
            </div>
          )}
          {drop.amount > 0 && <div className="flex items-center gap-1 pb-0.5 text-sm font-medium text-emerald-700"><TrendingDown className="h-4 w-4" /> down {etb(drop.amount)}</div>}
          <div className="ml-auto pb-0.5"><ScoreBadge score={s.score} label={s.label} /></div>
        </div>
        <div className="mt-3 text-xs text-slate-500">{l.sellerName} · {l.subCity ?? l.city} · posted {relTime(l.postedAt, now)} · {l.condition}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          {l.postUrl && <a className="btn btn-primary" href={l.postUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" /> Open the post</a>}
          <button className="btn btn-secondary" onClick={() => ui.openListing(l.id)}>Full details <ArrowRight className="h-4 w-4" /></button>
        </div>
      </div>
    </article>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { state, now } = useStore();
  const { scoped, market } = useScored();
  const ui = useUi();
  const budgets = state.settings.budgets;
  const fw = state.settings.freshWindowHours ?? 0;

  const k = useMemo(() => {
    const usable = scoped.filter((s) => s.listing.condition !== 'For Parts');
    const recent = market.filter((s) => s.listing.condition !== 'For Parts' && now - +new Date(s.listing.postedAt) < 72 * 3600_000);
    const leadRank = (s: Scored) => s.score + (s.listing.imageUrl ? 8 : -10) + (s.listing.verification?.status === 'verified' ? 6 : 0) + (s.sampleSize > 1 ? 6 : -6);
    const pickLead = (xs: Scored[]) => [...xs].sort((a, b) => leadRank(b) - leadRank(a))[0];
    const lead = pickLead(usable) ?? pickLead(recent) ?? null;
    const leadEarlier = !!lead && !usable.includes(lead);
    const rundownFresh = sortScored(usable, 'score').filter((s) => s !== lead);
    const filler = rundownFresh.length < 5 ? sortScored(recent.filter((s) => s !== lead && !usable.includes(s)), 'score').slice(0, 6 - rundownFresh.length) : [];
    return {
      usable, lead, leadEarlier,
      rundown: rundownFresh.slice(0, 6), filler,
      fresh: scoped.filter((s) => s.fresh).length,
      excellent: scoped.filter((s) => s.label === 'Excellent').length,
      newCount: market.filter((s) => isNewSinceVisit(s.listing)).length,
      drops: market.filter((s) => priceDrop(s.listing).amount > 0).sort((a, b) => priceDrop(b.listing).amount - priceDrop(a.listing).amount),
      avg: usable.length ? usable.reduce((a, s) => a + s.listing.priceEtb, 0) / usable.length : 0,
      ladder: budgets.map((b) => ({
        ...b,
        n: scoped.filter((s) => s.listing.priceEtb >= b.min && s.listing.priceEtb < b.max).length,
        all: market.filter((s) => s.listing.priceEtb >= b.min && s.listing.priceEtb < b.max).length,
      })),
      trend: dailyTrend(market, 14, now),
    };
  }, [scoped, market, budgets, now]);

  const maxAll = Math.max(1, ...k.ladder.map((b) => b.all));
  const openBudget = (id: string) => {
    try {
      const cur = JSON.parse(sessionStorage.getItem('eldf:filters') || '{}');
      sessionStorage.setItem('eldf:filters', JSON.stringify({ ...cur, budgetId: id }));
    } catch { /* ignore */ }
    ui.go('discover');
  };
  const windowText = fw > 0 ? `in the last ${fw} hours` : 'in the last 30 days';
  const headline = scoped.length === 0
    ? `Quiet so far: nothing new ${windowText}.`
    : `${scoped.length} laptop${scoped.length === 1 ? '' : 's'} posted ${windowText}.`;
  const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const c = dark
    ? { grid: '#34302b', axis: '#a59c8c', line: '#ff6a3d', area: '#34d399' }
    : { grid: '#ddd4c3', axis: '#71685a', line: '#c4321a', area: '#059669' };

  return (
    <div className="stagger space-y-10 sm:space-y-14">
      <ScanPanel />
      <header className="!mt-6 sm:!mt-8">
        <div className="kicker">{greeting()} · your Addis Ababa laptop brief</div>
        <h1 className="mt-2 max-w-4xl font-display text-[40px] font-semibold leading-[1.02] tracking-[-0.02em] text-slate-900 sm:text-6xl lg:text-7xl">
          {headline}
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-slate-600 sm:text-base">
          {state.settings.addisOnly ? 'Laptop shops in Addis Ababa only. ' : 'Laptop shops in all cities. '}
          Scores compare each post with {market.length} unsold posts from the last 30 days.
          {scoped.length === 0 && fw > 0 && <> Switch to <button className="link-u font-medium text-slate-900" onClick={() => ui.go('discover')}>24h or All</button> at the top to look further back.</>}
        </p>
      </header>

      <div className="grid grid-cols-2 gap-x-6 gap-y-6 border-y border-slate-200 py-5 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-slate-200 [&>*]:lg:pl-6 [&>*:first-child]:lg:pl-0">
        <Kpi label="Fresh" value={k.fresh} sub="posted under 5 hours ago" onClick={() => ui.go('discover')} />
        <Kpi label="Excellent deals" value={k.excellent} sub="score 80 or more" />
        <Kpi label="New since last visit" value={k.newCount} sub={PREV_VISIT ? relTime(new Date(PREV_VISIT).toISOString(), now) : 'first visit'} />
        <Kpi label="Price drops" value={k.drops.length} sub="since tracking began" />
        <Kpi label="Typical price" value={k.avg ? etbShort(k.avg) : '–'} sub={`ETB, ${windowText.replace('in the ', '')}`} />
      </div>

      {k.lead ? <Lead s={k.lead} earlier={k.leadEarlier} /> : (
        <div className="rounded-md border border-dashed border-slate-300 px-6 py-12 text-center text-slate-500">No live posts loaded yet. Check <button className="link-u" onClick={() => ui.go('sources')}>Sources</button>.</div>
      )}

      <div className="grid items-start gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-12">
        <Section title="The rundown" aside={k.filler.length ? 'topped up with the last 3 days' : `best scores ${windowText}`}>
          <RuledList numbered items={[...k.rundown, ...k.filler]} empty="Nothing else to show yet."
            metric={(s) => (
              <span className="flex flex-col items-end gap-1">
                <span className="font-semibold text-slate-900">{etb(s.listing.priceEtb)}</span>
                {!k.usable.includes(s) ? <span className="text-[10px] uppercase tracking-wider text-slate-400">earlier</span> : <ScoreBadge score={s.score} label={s.label} size="sm" />}
              </span>
            )} />
        </Section>
        <FairPrice market={market} />
      </div>

      <Section title="By budget" aside={`bar = last 30 days, figure = ${fw > 0 ? `last ${fw}h` : 'all'}`}>
        <div className="grid gap-px overflow-hidden rounded-md border border-slate-200 bg-slate-200 sm:grid-cols-5">
          {k.ladder.map((b) => (
            <button key={b.id} onClick={() => openBudget(b.id)} className="group flex items-center gap-4 bg-card px-4 py-3 text-left transition-colors hover:bg-paper sm:block sm:py-4">
              <div className="w-24 shrink-0 text-xs font-medium text-slate-600 sm:w-auto">{budgetRange(b)}</div>
              <div className="num font-display text-3xl font-semibold leading-none tracking-tight text-slate-900 transition-colors group-hover:text-royal sm:mt-2 sm:text-4xl">{b.n}</div>
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100 sm:mt-3">
                <div className="h-full rounded-full bg-slate-900/70 transition-all duration-700 group-hover:bg-royal" style={{ width: `${(b.all / maxAll) * 100}%` }} />
              </div>
              <div className="hidden text-[11px] text-slate-400 sm:mt-1 sm:block">{b.all} in 30 days</div>
            </button>
          ))}
        </div>
      </Section>

      <div className="grid gap-10 md:grid-cols-2 md:gap-12">
        <Section title="New since your last visit" aside={PREV_VISIT ? `last visit ${relTime(new Date(PREV_VISIT).toISOString(), now)}` : undefined}>
          <RuledList items={sortScored(market.filter((s) => isNewSinceVisit(s.listing)), 'score').slice(0, 5)}
            empty={PREV_VISIT ? 'Nothing new since you last looked.' : 'First visit in this browser. Next time, new posts collect here.'}
            metric={(s) => <span className="font-semibold">{etb(s.listing.priceEtb)}</span>} />
        </Section>
        <Section title="Price drops">
          <RuledList items={k.drops.slice(0, 5)}
            empty="No seller has lowered a price yet. Every refresh compares prices with the last one, so drops land here."
            metric={(s) => <span className="flex flex-col items-end"><span className="font-semibold text-emerald-700">−{etb(priceDrop(s.listing).amount).replace('ETB ', '')}</span><span className="text-[11px] text-slate-400 line-through">{etb(priceDrop(s.listing).from)}</span></span>} />
        </Section>
      </div>

      <Section title="Asking prices, last 14 days" aside="median and lowest per day, by posting date">
        <div className="h-60 sm:h-72">
          <ResponsiveContainer>
            <ComposedChart data={k.trend} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke={c.grid} vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: c.axis }} tickLine={false} axisLine={{ stroke: c.grid }} interval="preserveStartEnd" minTickGap={18} />
              <YAxis tick={{ fontSize: 11, fill: c.axis }} tickFormatter={(v: number) => etbShort(v)} width={44} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v, n) => [n === 'count' ? v : etb(Number(v)), n]} contentStyle={{ background: 'var(--card)', border: '1px solid var(--n200)', borderRadius: 6, fontSize: 12, color: 'var(--ink)' }} />
              <Area type="monotone" dataKey="min" name="Lowest" stroke={c.area} fill={c.area} fillOpacity={0.1} connectNulls />
              <Line type="monotone" dataKey="median" name="Median" stroke={c.line} strokeWidth={2.25} dot={{ r: 2.5, fill: c.line }} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Section>
    </div>
  );
}

