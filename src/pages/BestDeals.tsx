import { useUi } from '../lib/hooks';
import type { Page } from '../types';
import { useState } from 'react';
import { useScored } from '../lib/hooks';
import { sortScored } from '../lib/scoring';
import { ListingCard } from '../components/ListingCard';
import { Empty, PageHeader, Toggle, cx , PageTabs } from '../components/ui';

export default function BestDeals() {
  const ui = useUi();
  const { scoped } = useScored();
  const [min, setMin] = useState(65);
  const [freshOnly, setFreshOnly] = useState(false);
  const items = sortScored(
    scoped.filter((s) => s.score >= min && s.listing.condition !== 'For Parts' && (!freshOnly || s.fresh)),
    'score',
  );
  return (
    <>
      <PageTabs tabs={[{ id: 'discover', label: 'All laptops' }, { id: 'best', label: 'Best deals' }]} active="best" onPick={(id) => ui.go(id as Page)} />
      <PageHeader
        title="Best Deals"
        subtitle="Listings priced well below comparable ones, adjusted for specs, condition, seller trust and freshness."
        actions={
          <div className="flex items-center gap-3">
            {[80, 65, 50].map((v) => (
              <span key={v} onClick={() => setMin(v)} className={cx('chip', min === v ? 'border-royal bg-royal text-on-accent' : 'border-slate-300 bg-card')}>
                {v === 80 ? 'Excellent only' : v === 65 ? 'Good+' : 'Fair+'}
              </span>
            ))}
            <Toggle checked={freshOnly} onChange={setFreshOnly} label="Fresh < 5h" />
          </div>
        }
      />
      {items.length === 0 ? <Empty title="No deals at this level">Lower the threshold or add more listings so the price comparison has more data.</Empty> : (
        <div className="stagger grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {items.map((s) => <ListingCard key={s.listing.id} s={s} />)}
        </div>
      )}
    </>
  );
}
