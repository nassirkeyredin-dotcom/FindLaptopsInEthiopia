import { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useStore } from '../lib/store';
import { relTime } from '../lib/format';
import { cx } from './ui';

/** The shops are re-read by a scheduled job at minute 17 of hours 0, 5, 10, 15 and 20 UTC. */
function nextScheduledScan(now = Date.now()) {
  const d = new Date(now);
  for (let add = 0; add < 48; add++) {
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours() + add, 17));
    if (t.getUTCHours() % 5 === 0 && +t > now) return t;
  }
  return null;
}

// Only the GitHub Pages copy can point at its own GitHub Actions page.
function actionsUrl() {
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo ? `https://github.com/${m[1]}/${repo}/actions/workflows/deploy.yml` : null;
}

export function ScanPanel() {
  const { liveFeed, loadLiveFeed, now } = useStore();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const next = nextScheduledScan(now);
  const gh = actionsUrl();
  const v = liveFeed.verification ?? {};
  const shops = liveFeed.sources?.length ?? 0;
  const ok = liveFeed.state === 'ok';

  const check = async () => {
    setBusy(true); setResult(null);
    const added = await loadLiveFeed({ quiet: true });
    setBusy(false);
    if (added == null) setResult('Could not load the latest scan. Check your connection and try again.');
    else setResult(added > 0 ? `${added} new post${added === 1 ? '' : 's'} added.` : 'You already have everything from the latest scan.');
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
            Shops are scanned automatically every 5 hours{next ? `; next around ${next.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}.
            {result && <span className="ml-1 font-medium text-slate-800">{result}</span>}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <button className="btn btn-primary" onClick={check} disabled={busy}>
          <RefreshCw className={cx('h-4 w-4', busy && 'animate-spin')} /> {busy ? 'Checking…' : 'Check for new posts'}
        </button>
        {gh && (
          <a className="btn btn-secondary" href={gh} target="_blank" rel="noopener noreferrer"
            title="Opens GitHub. Press “Run workflow” there: the shops are re-read and this site updates in about 3 minutes. Then press “Check for new posts”.">
            Scan shops now <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </section>
  );
}
