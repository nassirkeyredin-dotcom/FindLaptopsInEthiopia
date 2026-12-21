import { useUi } from '../lib/hooks';
import type { Page } from '../types';
import { useMemo } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Legend, Line, LineChart,
} from 'recharts';
import { useStore } from '../lib/store';
import { useScored } from '../lib/hooks';
import { etb, etbShort, median } from '../lib/format';
import { PageHeader, Empty , PageTabs } from '../components/ui';
import { dailyTrend } from './Dashboard';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#e11d48', '#7c3aed', '#0891b2', '#64748b'];

function ChartCard({ title, note, children }: { title: string; note?: string; children: React.ReactElement }) {
  return (
    <div className="card p-4">
      <div className="text-sm font-semibold">{title}</div>
      {note && <div className="text-[11px] text-slate-400">{note}</div>}
      <div className="mt-2 h-64"><ResponsiveContainer>{children}</ResponsiveContainer></div>
    </div>
  );
}

export default function Analytics() {
  const ui = useUi();
  const { now } = useStore();
  const { market: scoped } = useScored();
  const usable = scoped.filter((s) => s.listing.condition !== 'For Parts');

  const d = useMemo(() => {
    const group = <K extends string>(key: (s: (typeof usable)[number]) => K | null | undefined) => {
      const m = new Map<string, number[]>();
      for (const s of usable) { const k = key(s); if (k) (m.get(k) ?? m.set(k, []).get(k)!).push(s.listing.priceEtb); }
      return [...m.entries()].map(([name, v]) => ({ name, median: Math.round(median(v)), n: v.length })).sort((a, b) => b.n - a.n);
    };
    const ramGroups = group((s) => `${s.listing.ramGb}GB`).sort((a, b) => parseInt(a.name) - parseInt(b.name));
    return {
      brand: group((s) => s.listing.brand),
      sub: group((s) => s.listing.subCity ?? null),
      platform: group((s) => s.listing.platform),
      ram: ramGroups,
      scatter: usable.map((s) => ({ gen: s.listing.cpuGen ?? 0, price: s.listing.priceEtb, score: s.score, name: s.listing.title })),
      labels: (['Excellent', 'Good', 'Fair', 'Overpriced'] as const).map((l) => ({ name: l, value: usable.filter((s) => s.label === l).length })),
      trend: dailyTrend(scoped, 14, now),
    };
  }, [usable, scoped, now]);

  if (!usable.length) return (<><PageTabs tabs={[{ id: 'compare', label: 'Price table' }, { id: 'analytics', label: 'Charts' }]} active="analytics" onPick={(id) => ui.go(id as Page)} />
      <PageHeader title="Price Analytics" /><Empty title="No data to chart yet" /></>);
  const fmt = (v: unknown) => etb(Number(v));

  return (
    <>
      <PageHeader title="Price Analytics" subtitle={`Based on ${usable.length} unsold listings from the last 30 days, not just the fresh window (for-parts excluded).`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Median price by brand">
          <BarChart data={d.brand}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tickFormatter={etbShort} tick={{ fontSize: 11 }} width={44} /><Tooltip formatter={fmt} /><Bar dataKey="median" fill="#2563eb" radius={[4, 4, 0, 0]} /></BarChart>
        </ChartCard>
        <ChartCard title="Median price by sub-city">
          <BarChart data={d.sub}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tickFormatter={etbShort} tick={{ fontSize: 11 }} width={44} /><Tooltip formatter={fmt} /><Bar dataKey="median" fill="#10b981" radius={[4, 4, 0, 0]} /></BarChart>
        </ChartCard>
        <ChartCard title="Price vs CPU generation" note="Each dot is a listing; bigger dot = higher deal score">
          <ScatterChart><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis type="number" dataKey="gen" name="CPU gen" domain={['dataMin - 1', 'dataMax + 1']} tick={{ fontSize: 11 }} /><YAxis type="number" dataKey="price" name="Price" tickFormatter={etbShort} tick={{ fontSize: 11 }} width={44} /><ZAxis dataKey="score" range={[20, 160]} name="Score" /><Tooltip formatter={(v, n) => (n === 'Price' ? etb(Number(v)) : v)} /><Scatter data={d.scatter} fill="#7c3aed" fillOpacity={0.6} /></ScatterChart>
        </ChartCard>
        <ChartCard title="Median price by RAM">
          <BarChart data={d.ram}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tickFormatter={etbShort} tick={{ fontSize: 11 }} width={44} /><Tooltip formatter={fmt} /><Bar dataKey="median" fill="#f59e0b" radius={[4, 4, 0, 0]} /></BarChart>
        </ChartCard>
        <ChartCard title="Listings by platform">
          <PieChart><Pie data={d.platform} dataKey="n" nameKey="name" outerRadius={90} label={(e: { name?: string; value?: number }) => `${e.name} (${e.value})`}>{d.platform.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart>
        </ChartCard>
        <ChartCard title="Deal label distribution">
          <PieChart><Pie data={d.labels} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90}>{['#10b981', '#2563eb', '#f59e0b', '#e11d48'].map((c) => <Cell key={c} fill={c} />)}</Pie><Legend wrapperStyle={{ fontSize: 12 }} /><Tooltip /></PieChart>
        </ChartCard>
        <div className="lg:col-span-2">
          <ChartCard title="Daily listings and median price (14 days)">
            <LineChart data={d.trend}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="day" tick={{ fontSize: 11 }} /><YAxis yAxisId="p" tickFormatter={etbShort} tick={{ fontSize: 11 }} width={44} /><YAxis yAxisId="c" orientation="right" tick={{ fontSize: 11 }} width={30} /><Tooltip formatter={(v, n) => (n === 'Listings' ? v : etb(Number(v)))} /><Legend wrapperStyle={{ fontSize: 12 }} /><Line yAxisId="p" dataKey="median" name="Median price" stroke="#2563eb" connectNulls /><Line yAxisId="c" dataKey="count" name="Listings" stroke="#10b981" /></LineChart>
          </ChartCard>
        </div>
      </div>
    </>
  );
}
