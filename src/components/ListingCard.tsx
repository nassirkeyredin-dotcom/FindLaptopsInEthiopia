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
    <article className="group flex flex-col">
      <button className="relative block aspect-[4/3] w-full overflow-hidden rounded-md bg-surface" onClick={() => ui.openListing(l.id)} aria-label={`Open ${l.title}`}>
        <LaptopImage src={l.imageUrl} brand={l.brand} className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.035]" />
        <div className="absolute left-2 top-2 flex flex-wrap gap-1">
          <SourceBadge type={l.sourceType} />
          {s.fresh && <FreshBadge />}
          <VerifyBadge v={l.verification} />
          {isNewSinceVisit(l) && <span className="inline-flex items-center rounded-md bg-royal px-1.5 py-0.5 text-[10px] font-bold text-on-accent">NEW</span>}
          {priceDrop(l).amount > 0 && <span className="inline-flex items-center rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white" title={`Was ${etb(priceDrop(l).from)}`}>↓ {etb(priceDrop(l).amount)}</span>}
        </div>
        {dupes > 0 && (
          <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            +{dupes} similar
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col pt-3">
        <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500">
          <Avatar name={l.sellerName} size={18} />
          <span className="truncate font-semibold text-slate-700">{l.sellerName}</span>
          <span className="text-slate-300">/</span>
          <span className="flex shrink-0 items-center gap-0.5"><MapPin className="h-3 w-3" />{l.subCity ?? l.city}</span>
          <span className="text-slate-300">/</span>
          <span className="shrink-0" title={new Date(l.postedAt).toLocaleString()}>{relTime(l.postedAt, now)}</span>
        </div>
        <div className="mt-1.5 flex items-start justify-between gap-2">
          <button onClick={() => ui.openListing(l.id)} className="text-left font-display text-[17px] font-semibold leading-snug tracking-tight text-slate-900 decoration-royal decoration-2 underline-offset-4 hover:underline">
            {l.title}
          </button>
          <button
            className="mt-0.5 text-slate-400 transition-colors hover:text-royal"
            title={l.saved ? 'Remove from My list' : 'Save to My list'}
            aria-label={l.saved ? 'Remove from My list' : 'Save to My list'}
            onClick={() => updateListing(l.id, { saved: !l.saved })}
          >
            {l.saved ? <BookmarkCheck className="h-5 w-5 text-royal" /> : <Bookmark className="h-5 w-5" />}
          </button>
        </div>

        <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2">
          <div className="num text-xl font-semibold tracking-tight text-slate-900">{etb(l.priceEtb)}</div>
          <ScoreBadge score={s.score} label={s.label} size="sm" />
        </div>
        <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-slate-500" title={s.rationale}>
          <span className={cx('font-medium', s.estProfit >= 0 ? 'text-emerald-700' : 'text-rose-700')} title={s.profitIsEstimate ? 'Estimated: resale value is a guess' : undefined}>
            {s.profitIsEstimate ? '~' : ''}{s.estProfit >= 0 ? '+' : ''}{etb(s.estProfit).replace('ETB ', '')} resale margin.
          </span>{' '}{s.rationale}
        </p>

        <div className="mt-auto flex flex-wrap gap-1 pt-3">
          {l.postUrl ? (
            <a href={l.postUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">
              <ExternalLink className="h-3.5 w-3.5" /> Open post
            </a>
          ) : (
            <span className="btn btn-secondary btn-sm cursor-not-allowed opacity-60" title={l.sourceType === 'DEMO' ? 'DEMO listing: there is no real post' : 'No post URL saved yet'}>
              <ExternalLink className="h-3.5 w-3.5" /> No post link
            </span>
          )}
          <button className="btn btn-ghost btn-sm" title="Update link (if the post moved)" aria-label="Update link" onClick={() => ui.openUpdateLink(l.id)}>
            <Link2 className="h-3.5 w-3.5" />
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
    </article>
  );
}
