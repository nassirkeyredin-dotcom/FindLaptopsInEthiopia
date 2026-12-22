import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { etb, pct } from '../lib/format';
import { Kpi, Notice, PageHeader, cx } from '../components/ui';

interface Inputs { purchase: number; transport: number; repair: number; accessories: number; other: number; resale: number; targetMargin: number }

export function calcProfit(i: Inputs, risky = false) {
  const costs = i.transport + i.repair + i.accessories + i.other;
  const total = i.purchase + costs;
  const net = i.resale - total;
  const margin = i.resale > 0 ? net / i.resale : 0;
  const roi = total > 0 ? net / total : 0;
  // Highest purchase price that still leaves the target margin on the expected resale.
  const maxBuy = Math.max(0, i.resale * (1 - i.targetMargin / 100) - costs);
  const breakEven = total;
  let riskPoints = 0;
  if (margin < 0.05) riskPoints += 2; else if (margin < 0.15) riskPoints += 1;
  if (i.repair > i.purchase * 0.15) riskPoints += 1;
  if (risky) riskPoints += 1;
  const risk: 'Low' | 'Medium' | 'High' = riskPoints >= 3 ? 'High' : riskPoints >= 1 ? 'Medium' : 'Low';
  return { costs, total, net, margin, roi, maxBuy, breakEven, risk };
}

export default function Profit() {
  const { state } = useStore();
  const { byId } = useScored();
  const ui = useUi();
  const [inp, setInp] = useState<Inputs>({ purchase: 25000, transport: state.settings.transportDefaultEtb, repair: 0, accessories: 0, other: 0, resale: 29000, targetMargin: 12 });
  const [linked, setLinked] = useState<string | null>(null);

  useEffect(() => {
    const s = ui.profitListingId ? byId.get(ui.profitListingId) : undefined;
    if (s) {
      setLinked(s.listing.id);
      setInp((cur) => ({ ...cur, purchase: s.listing.priceEtb, resale: Math.round(s.listing.expectedResaleEtb ?? s.marketMedian ?? cur.resale) }));
    }
  }, [ui.profitListingId]); // eslint-disable-line react-hooks/exhaustive-deps

  const ls = linked ? byId.get(linked) : undefined;
  const risky = !!ls && (ls.listing.condition === 'Used - Fair' || ls.listing.condition === 'For Parts' ||
    ['Avoid', 'Needs Verification'].includes(state.sellers.find((x) => x.id === ls.listing.sellerId)?.trust ?? ''));
  const r = calcProfit(inp, risky);
  const field = (k: keyof Inputs, label: string, hint?: string) => (
    <div>
      <label className="label">{label}</label>
      <input className="input" type="number" min={0} value={inp[k]} onChange={(e) => setInp({ ...inp, [k]: Math.max(0, Number(e.target.value) || 0) })} />
      {hint && <div className="mt-0.5 text-[10px] text-slate-400">{hint}</div>}
    </div>
  );
  const riskCls = { Low: 'border-emerald-300', Medium: 'border-amber-300', High: 'border-rose-300' } as const;

  return (
    <>
      <PageHeader title="Profit calculator" subtitle="Total investment = purchase + transport + repair + accessories + other. All values in ETB." />
      {ls && (
        <div className="mb-4"><Notice tone="blue">Prefilled from <button className="font-semibold underline" onClick={() => ui.openListing(ls.listing.id)}>{ls.listing.title}</button> ({ls.listing.sourceType}). Expected resale {ls.listing.expectedResaleEtb ? 'is from the listing record' : 'uses the market median'}{ls.profitIsEstimate ? ' and is an estimate' : ''}.{' '}
          <button className="underline" onClick={() => setLinked(null)}>Unlink</button></Notice></div>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card space-y-3 p-4">
          {field('purchase', 'Purchase price')}
          {field('transport', 'Transport', 'Ride / delivery within Addis Ababa')}
          {field('repair', 'Repair', 'Battery, screen, keyboard, etc.')}
          {field('accessories', 'Accessories', 'Charger, bag, mouse')}
          {field('other', 'Other costs', 'Cleaning, OS install, listing fees')}
          <hr className="border-slate-200" />
          {field('resale', 'Expected resale price')}
          {field('targetMargin', 'Target margin %', 'Used for the max buy price')}
        </div>
        <div className="space-y-4 lg:col-span-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Kpi label="Total investment" value={etb(r.total)} sub={`${etb(inp.purchase)} + ${etb(r.costs)} costs`} tone="slate" />
            <Kpi label="Net profit" value={<span className={r.net >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{etb(r.net)}</span>} tone={r.net >= 0 ? 'emerald' : 'rose'} />
            <Kpi label="Margin" value={pct(r.margin)} sub="net profit ÷ resale" />
            <Kpi label="ROI" value={pct(r.roi)} sub="net profit ÷ total investment" />
            <Kpi label="Max buy price" value={etb(r.maxBuy)} sub={`keeps a ${inp.targetMargin}% margin`} tone="amber" />
            <Kpi label="Break-even resale" value={etb(r.breakEven)} sub="sell above this to profit" tone="slate" />
          </div>
          <div className={cx('card p-4', riskCls[r.risk])}>
            <div className="flex items-center justify-between">
              <div className="font-semibold">Risk level</div>
              <span className={cx('rounded-full px-3 py-1 text-sm font-bold',
                r.risk === 'Low' ? 'bg-emerald-100 text-emerald-800' : r.risk === 'Medium' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800')}>{r.risk}</span>
            </div>
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-slate-600">
              <li>Margin {pct(r.margin)}: {r.margin < 0.05 ? 'very thin, little room for surprises' : r.margin < 0.15 ? 'moderate' : 'healthy'}.</li>
              {inp.repair > inp.purchase * 0.15 && <li>Repair cost is over 15% of the purchase price.</li>}
              {risky && <li>Linked listing has a weaker condition or a seller tagged Avoid / Needs Verification.</li>}
              <li>Risk is a rule of thumb, not a guarantee. Check the BIOS lock, battery health and that the serial matches before paying.</li>
            </ul>
          </div>
          <div className="card p-4">
            <div className="mb-2 text-sm font-semibold">Breakdown</div>
            <div className="flex h-6 overflow-hidden rounded-full bg-slate-100 text-[10px] font-semibold text-white">
              {[['purchase', '#2563eb'], ['transport', '#0891b2'], ['repair', '#f59e0b'], ['accessories', '#7c3aed'], ['other', '#64748b']].map(([k, c]) => {
                const v = inp[k as keyof Inputs] as number;
                const w = inp.resale > 0 ? (v / Math.max(inp.resale, r.total)) * 100 : 0;
                return w > 0 ? <div key={k} style={{ width: `${w}%`, background: c }} className="flex items-center justify-center overflow-hidden" title={`${k}: ${etb(v)}`}>{w > 8 ? k : ''}</div> : null;
              })}
              {r.net > 0 && <div style={{ width: `${(r.net / inp.resale) * 100}%` }} className="flex items-center justify-center bg-emerald-500">profit</div>}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
