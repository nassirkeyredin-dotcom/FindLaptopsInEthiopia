import { Bookmark, BookmarkCheck, Copy, ExternalLink, GitCompare, Link2, MapPin } from 'lucide-react';
import { priceDrop, type Scored } from '../lib/scoring';
import { isNewSinceVisit, useStore } from '../lib/store';
import { useUi } from '../lib/hooks';
import { copyText, etb, relTime } from '../lib/format';
import { Avatar, FreshBadge, LaptopImage, ScoreBadge, SourceBadge, VerifyBadge, cx } from './ui';

export function ListingCard({ s, dupes = 0 }: { s: Scored; dupes?: number }) {
  const { updateListing, toast, now } = useStore();
  const ui = useUi();
  const l = s.listing;
  const inCompare = ui.compareIds.includes(l.id);

  return (
    <div className="card group flex flex-col overflow-hidden transition-shadow hover:shadow-md">
      <button className="relative block aspect-[16/10] w-full overflow-hidden" onClick={() => ui.openListing(l.id)}>
        <LaptopImage src={l.imageUrl} brand={l.brand} className="h-full w-full" />
        <div className="absolute left-2 top-2 flex flex-wrap gap-1">
          <SourceBadge type={l.sourceType} />
          {s.fresh && <FreshBadge />}
          <VerifyBadge v={l.verification} />
          {isNewSinceVisit(l) && <span className="inline-flex items-center rounded-md bg-royal px-1.5 py-0.5 text-[10px] font-bold text-white">NEW</span>}
          {priceDrop(l).amount > 0 && <span className="inline-flex items-center rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white" title={`Was ${etb(priceDrop(l).from)}`}>↓ {etb(priceDrop(l).amount)}</span>}
        </div>
        {dupes > 0 && (
          <span className="absolute bottom-2 right-2 rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            +{dupes} similar
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <button onClick={() => ui.openListing(l.id)} className="text-left text-sm font-semibold leading-snug text-slate-900 hover:text-royal">
            {l.title}
          </button>
          <button
            className="text-slate-400 hover:text-royal"
            title={l.saved ? 'Unsave' : 'Save'}
            onClick={() => updateListing(l.id, { saved: !l.saved })}
          >
            {l.saved ? <BookmarkCheck className="h-5 w-5 text-royal" /> : <Bookmark className="h-5 w-5" />}
          </button>
        </div>

        <div className="flex items-baseline justify-between">
          <div className="text-lg font-bold text-slate-900">{etb(l.priceEtb)}</div>
          <div className={cx('text-xs font-medium', s.estProfit >= 0 ? 'text-emerald-600' : 'text-rose-600')} title={s.profitIsEstimate ? 'Estimated: resale value is a guess' : undefined}>
            {s.profitIsEstimate ? '~' : ''}{s.estProfit >= 0 ? '+' : ''}{etb(s.estProfit).replace('ETB ', '')} profit
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <ScoreBadge score={s.score} label={s.label} size="sm" />
          <span className="text-[11px] text-slate-500">{l.condition}</span>
        </div>
        <p className="line-clamp-2 text-[11px] leading-snug text-slate-500" title={s.rationale}>{s.rationale}</p>

        <div className="mt-auto flex items-center gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
          <Avatar name={l.sellerName} size={22} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium text-slate-700">{l.sellerName}</div>
            <div className="flex items-center gap-1">
              <span>{l.platform}</span>·<MapPin className="h-3 w-3" />{l.subCity ?? l.city}·<span title={new Date(l.postedAt).toLocaleString()}>{relTime(l.postedAt, now)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1">
          {l.postUrl ? (
            <a href={l.postUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">
              <ExternalLink className="h-3.5 w-3.5" /> Open Post
            </a>
          ) : (
            <span className="btn btn-secondary btn-sm cursor-not-allowed opacity-60" title={l.sourceType === 'DEMO' ? 'DEMO listing: there is no real post' : 'No post URL saved yet'}>
              <ExternalLink className="h-3.5 w-3.5" /> No post link
            </span>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => ui.openUpdateLink(l.id)}>
            <Link2 className="h-3.5 w-3.5" /> Update Link
          </button>
          {l.postUrl && (
            <button
              className="btn btn-ghost btn-sm"
              title="Copy link"
              onClick={async () => toast((await copyText(l.postUrl!)) ? 'Link copied' : 'Copy failed: select and copy manually', 'success')}
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            className={cx('btn btn-sm', inCompare ? 'btn-primary' : 'btn-ghost')}
            title="Add to comparison (max 5)"
            onClick={() => ui.toggleCompare(l.id)}
          >
            <GitCompare className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
