import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useStore } from '../lib/store';
import { relTime } from '../lib/format';
import { cx } from './ui';

/** The shops are re-read by a scheduled job at minute 17 of every hour (GitHub may start it a few minutes late). */
function nextScheduledScan(now = Date.now()) {
  const d = new Date(now);
  for (let add = 0; add < 48; add++) {
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours() + add, 17));
    if (+t > now) return t;
  }
  return null;
}


export function ScanPanel() {
  const { liveFeed, loadLiveFeed, now } = useStore();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const next = nextScheduledScan(now);
  const v = liveFeed.verification ?? {};
  const shops = liveFeed.sources?.length ?? 0;
  const ok = liveFeed.state === 'ok';

  const check = async () => {
    setBusy(true); setResult(null);
    const added = await loadLiveFeed({ quiet: true });
    setBusy(false);
    if (added == null) setResult('Could not load the latest scan. Check your connection and try again.');
    else setResult(added > 0 ? `Updated: ${added} new post${added === 1 ? '' : 's'}.` : 'Updated: no new posts since the last scan.');
  };

  return (
    <section aria-label="Scan" className="flex flex-col gap-3 rounded-md border border-slate-200 bg-card px-4 py-3 sm:flex-row sm:items-center sm:gap-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', ok ? 'bg-emerald-500' : liveFeed.state === 'loading' ? 'animate-pulse bg-amber-400' : 'bg-rose-500')} />
        <div className="min-w-0 text-sm">
          <div className="text-slate-900">
            {ok ? <>Last scan <b className="font-semibold">{relTime(liveFeed.generatedAt, now)}</b>: {shops} shops read, {liveFeed.count} posts with a price{v.sold ? `, ${v.sold} sold hidden` : ''}.</>
              : liveFeed.state === 'loading' ? 'Loading the latest scan…' : `Scan results unavailable${liveFeed.error ? `: ${liveFeed.error}` : '.'}`}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Shops are scanned every hour and this page updates itself every few minutes{next ? `; next scan around ${next.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}.
            {result && <span className="ml-1 font-medium text-slate-800">{result}</span>}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <button className="btn btn-primary" onClick={check} disabled={busy}>
          <RefreshCw className={cx('h-4 w-4', busy && 'animate-spin')} /> {busy ? 'Updating…' : 'Update now'}
        </button>
      </div>
    </section>
  );
}
