import type { Page } from '../types';
import { useState } from 'react';
import { useStore } from '../lib/store';
import { useScored, useUi } from '../lib/hooks';
import { STAGES, type Stage } from '../types';
import { etb, etbShort } from '../lib/format';
import { PageHeader, ScoreBadge, SourceBadge, cx , PageTabs } from '../components/ui';

export default function Pipeline() {
  const { updateListing } = useStore();
  const { all } = useScored();
  const ui = useUi();
  const [over, setOver] = useState<Stage | null>(null);
  const inPipe = all.filter((s) => s.listing.stage);
  const candidates = all.filter((s) => !s.listing.stage && s.listing.saved);

  return (
    <>
      <PageTabs tabs={[{ id: 'saved', label: 'Saved' }, { id: 'pipeline', label: 'Buying steps' }]} active="pipeline" onPick={(id) => ui.go(id as Page)} />
      <PageHeader title="Buying Pipeline" subtitle="Drag cards between stages (or use the arrows). Saved laptops can be added below." />
      {candidates.length > 0 && (
        <div className="card mb-4 p-3">
          <div className="mb-2 text-xs font-medium text-slate-500">Saved, not in pipeline yet</div>
          <div className="flex flex-wrap gap-2">
            {candidates.map((s) => (
              <button key={s.listing.id} className="chip border-slate-300 bg-white hover:border-royal" onClick={() => updateListing(s.listing.id, { stage: 'Discovered' })}>
                + {s.listing.title.slice(0, 40)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((stage, si) => {
          const items = inPipe.filter((s) => s.listing.stage === stage);
          const total = items.reduce((a, s) => a + s.listing.priceEtb, 0);
          return (
            <div key={stage}
              onDragOver={(e) => { e.preventDefault(); setOver(stage); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); updateListing(e.dataTransfer.getData('text/plain'), { stage }); setOver(null); }}
              className={cx('flex w-64 shrink-0 flex-col rounded-xl border bg-slate-100/70 p-2', over === stage ? 'border-royal bg-blue-50' : 'border-slate-200')}>
              <div className="mb-2 flex items-center justify-between px-1">
                <div className="text-sm font-semibold text-slate-800">{stage}</div>
                <div className="text-[11px] text-slate-500">{items.length} · {etbShort(total)}</div>
              </div>
              <div className="min-h-24 space-y-2">
                {items.map((s) => (
                  <div key={s.listing.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', s.listing.id)}
                    className="card cursor-grab p-2.5 active:cursor-grabbing">
                    <button className="text-left text-xs font-medium text-slate-800 hover:text-royal" onClick={() => ui.openListing(s.listing.id)}>{s.listing.title}</button>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-sm font-bold">{etb(s.listing.priceEtb)}</span>
                      <ScoreBadge score={s.score} label={s.label} size="sm" />
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <SourceBadge type={s.listing.sourceType} />
                      <div className="flex gap-1">
                        <button className="btn btn-ghost btn-sm" disabled={si === 0} onClick={() => updateListing(s.listing.id, { stage: STAGES[si - 1] })}>←</button>
                        <button className="btn btn-ghost btn-sm" disabled={si === STAGES.length - 1} onClick={() => updateListing(s.listing.id, { stage: STAGES[si + 1] })}>→</button>
                        <button className="btn btn-ghost btn-sm text-rose-600" title="Remove from pipeline" onClick={() => updateListing(s.listing.id, { stage: undefined })}>×</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
