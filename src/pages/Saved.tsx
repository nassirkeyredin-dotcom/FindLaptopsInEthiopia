import type { Page } from '../types';
import { GitCompare } from 'lucide-react';
import { useScored, useUi } from '../lib/hooks';
import { useStore } from '../lib/store';
import { ListingCard } from '../components/ListingCard';
import { Empty, PageHeader , PageTabs } from '../components/ui';

export default function Saved() {
  const { all } = useScored();
  const ui = useUi();
  const { toast } = useStore();
  const saved = all.filter((s) => s.listing.saved);
  const compareSaved = () => {
    const ids = saved.slice(0, 5).map((s) => s.listing.id);
    ids.forEach((id) => { if (!ui.compareIds.includes(id)) ui.toggleCompare(id); });
    if (saved.length > 5) toast('Only the first 5 saved laptops were added to the comparison');
    ui.openCompare();
  };
  return (
    <>
      <PageTabs tabs={[{ id: 'saved', label: 'Saved' }, { id: 'pipeline', label: 'Buying steps' }]} active="saved" onPick={(id) => ui.go(id as Page)} />
      <PageHeader
        title="Saved Laptops"
        subtitle={`${saved.length} saved. Tick the compare icon on up to 5 cards, then open the comparison.`}
        actions={<>
          <button className="btn btn-secondary" disabled={saved.length < 2} onClick={compareSaved}><GitCompare className="h-4 w-4" /> Compare saved</button>
          <button className="btn btn-primary" disabled={ui.compareIds.length < 2} onClick={ui.openCompare}>Open comparison ({ui.compareIds.length}/5)</button>
        </>}
      />
      {saved.length === 0 ? <Empty title="Nothing saved yet">Use the bookmark icon on any listing card.</Empty> : (
        <div className="stagger grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {saved.map((s) => <ListingCard key={s.listing.id} s={s} />)}
        </div>
      )}
    </>
  );
}
