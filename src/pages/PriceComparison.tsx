import { useUi } from '../lib/hooks';
import type { Page } from '../types';
import { useMemo, useState } from 'react';
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { useScored } from '../lib/hooks';
import { modelStats } from '../lib/scoring';
import { etb } from '../lib/format';
import { PageHeader, cx , PageTabs } from '../components/ui';
import { PLATFORMS } from '../types';
import { FairPrice } from '../components/FairPrice';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#e11d48', '#7c3aed'];

export default function PriceComparison() {
  const ui = useUi();
  const { market: scoped } = useScored();
  const stats = useMemo(() => modelStats(scoped.map((s) => s.listing)), [scoped]);
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = (picked.length ? stats.filter((s) => picked.includes(s.key)) : stats.slice(0, 3)).slice(0, 5);
  const platforms = PLATFORMS.filter((p) => chosen.some((c) => c.byPlatform[p] != null));
  const radar = platforms.map((p) => ({ platform: p, ...Object.fromEntries(chosen.map((c) => [c.key, c.byPlatform[p] ?? 0])) }));
  const confCls = { High: 'bg-emerald-100 text-emerald-800', Medium: 'bg-amber-100 text-amber-800', Low: 'bg-rose-100 text-rose-800' };

  return (
    <>
      <PageTabs tabs={[{ id: 'compare', label: 'Price table' }, { id: 'analytics', label: 'Charts' }]} active="compare" onPick={(id) => ui.go(id as Page)} />
      <PageHeader title="Prices" subtitle="Model-level asking prices in ETB from all unsold posts the fetcher has seen in the last 30 days, not just the fresh window (for-parts units excluded). Confidence is based on sample size: High ≥ 8, Medium ≥ 4, Low < 4." />
      <div className="mb-8 max-w-2xl"><FairPrice market={scoped} compact /></div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className="p-3">Compare</th><th>Model</th><th>Min</th><th>Median</th><th>Avg</th><th>Max</th><th>Sample</th><th>Confidence</th></tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.key} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="p-3"><input type="checkbox" checked={chosen.some((c) => c.key === s.key)} onChange={(e) => {
                  const base = picked.length ? picked : chosen.map((c) => c.key);
                  setPicked(e.target.checked ? [...base, s.key].slice(-5) : base.filter((k) => k !== s.key));
                }} /></td>
                <td className="font-medium">{s.brand} {s.model}</td>
                <td className="text-emerald-700">{etb(s.min)}</td><td className="font-semibold">{etb(s.median)}</td>
                <td>{etb(s.avg)}</td><td className="text-rose-700">{etb(s.max)}</td><td>{s.n}</td>
                <td><span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', confCls[s.confidence])}>{s.confidence}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card mt-4 p-4">
        <div className="mb-1 text-sm font-semibold">Cross-platform radar (median price per platform)</div>
        <div className="mb-2 text-xs text-slate-500">Tick up to 5 models above. A platform with no listings for a model shows as 0.</div>
        {platforms.length < 3 ? (
          <div className="text-sm text-slate-500">These models appear on fewer than 3 platforms, so a radar wouldn't say much. Pick other models.</div>
        ) : (
          <div className="h-80">
            <ResponsiveContainer>
              <RadarChart data={radar} outerRadius="72%">
                <PolarGrid /><PolarAngleAxis dataKey="platform" tick={{ fontSize: 12 }} />
                <PolarRadiusAxis tick={{ fontSize: 9 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                {chosen.map((c, i) => <Radar key={c.key} name={`${c.brand} ${c.model}`} dataKey={c.key} stroke={COLORS[i]} fill={COLORS[i]} fillOpacity={0.12} />)}
                <Legend wrapperStyle={{ fontSize: 12 }} /><Tooltip formatter={(v) => (Number(v) ? etb(Number(v)) : 'no listings')} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </>
  );
}
