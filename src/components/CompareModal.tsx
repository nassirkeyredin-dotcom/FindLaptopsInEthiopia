import { useScored, useUi } from '../lib/hooks';
import { etb, relTime } from '../lib/format';
import { LaptopImage, Modal, ScoreBadge, SourceBadge } from './ui';
import type { Scored } from '../lib/scoring';

export function CompareModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { byId } = useScored();
  const ui = useUi();
  const items = ui.compareIds.map((id) => byId.get(id)).filter(Boolean) as Scored[];
  const best = (vals: number[], higher = true) => (higher ? Math.max(...vals) : Math.min(...vals));

  const rows: { label: string; get: (s: Scored) => React.ReactNode; num?: (s: Scored) => number; higher?: boolean }[] = [
    { label: 'Price', get: (s) => etb(s.listing.priceEtb), num: (s) => s.listing.priceEtb, higher: false },
    { label: 'Deal score', get: (s) => <ScoreBadge score={s.score} label={s.label} size="sm" />, num: (s) => s.score },
    { label: 'Est. profit', get: (s) => etb(s.estProfit), num: (s) => s.estProfit },
    { label: 'CPU', get: (s) => `${s.listing.cpu}${s.listing.cpuGen ? ` · gen ${s.listing.cpuGen}` : ''}`, num: (s) => s.listing.cpuGen ?? 0 },
    { label: 'RAM', get: (s) => `${s.listing.ramGb} GB`, num: (s) => s.listing.ramGb },
    { label: 'Storage', get: (s) => `${s.listing.storageGb} GB ${s.listing.storageType}`, num: (s) => s.listing.storageGb },
    { label: 'Condition', get: (s) => s.listing.condition },
    { label: 'Location', get: (s) => s.listing.subCity ?? s.listing.city },
    { label: 'Seller', get: (s) => s.listing.sellerName },
    { label: 'Posted', get: (s) => relTime(s.listing.postedAt) },
    { label: 'Source', get: (s) => <SourceBadge type={s.listing.sourceType} /> },
    { label: 'Post link', get: (s) => (s.listing.postUrl ? <a className="text-royal underline" href={s.listing.postUrl} target="_blank" rel="noopener noreferrer">Open</a> : '—') },
  ];

  return (
    <Modal open={open} onClose={onClose} wide="xl" title={`Compare laptops (${items.length}/5)`}>
      {items.length < 2 ? (
        <div className="text-sm text-slate-500">Pick at least 2 laptops with the compare button on a card (up to 5).</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr>
                <th className="w-32" />
                {items.map((s) => (
                  <th key={s.listing.id} className="p-2 text-left align-top">
                    <LaptopImage src={s.listing.imageUrl} brand={s.listing.brand} className="mb-2 aspect-[16/10] w-full rounded" />
                    <div className="text-xs font-semibold">{s.listing.title}</div>
                    <button className="mt-1 text-[11px] text-rose-600" onClick={() => ui.toggleCompare(s.listing.id)}>Remove</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const b = r.num ? best(items.map(r.num), r.higher !== false) : null;
                return (
                  <tr key={r.label} className="border-t border-slate-100">
                    <td className="p-2 text-xs font-medium text-slate-500">{r.label}</td>
                    {items.map((s) => (
                      <td key={s.listing.id} className={`p-2 text-xs ${r.num && r.num(s) === b ? 'bg-emerald-50 font-semibold text-emerald-800' : ''}`}>{r.get(s)}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-slate-400">Green marks the best value in each row.</p>
        </div>
      )}
    </Modal>
  );
}
