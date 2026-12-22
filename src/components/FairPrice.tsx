import { useMemo, useState } from 'react';
import { Scale } from 'lucide-react';
import type { Scored } from '../lib/scoring';
import { confidenceFor, modelKey } from '../lib/scoring';
import { localParseListing } from '../lib/localParse';
import { etb, median } from '../lib/format';
import { useUi } from '../lib/hooks';
import { cx } from './ui';

/** "Is this a fair price?": type a laptop + price, compare it with the real posts the app has seen. */
export function FairPrice({ market, compact = false }: { market: Scored[]; compact?: boolean }) {
  const ui = useUi();
  const [text, setText] = useState('');
  const [price, setPrice] = useState('');

  const result = useMemo(() => {
    const q = text.trim();
    const p = Number(price.replace(/[^\d.]/g, '')) * (/k\s*$/i.test(price.trim()) ? 1000 : 1);
    if (q.length < 3) return null;
    const parsed = localParseListing(q).fields;
    const pool = market.filter((s) => s.listing.condition !== 'For Parts').map((s) => s.listing);
    let comps = parsed.model && !/unknown/i.test(parsed.model)
      ? pool.filter((l) => modelKey(l) === modelKey({ brand: parsed.brand ?? '', model: parsed.model! }) || l.model.toLowerCase() === parsed.model!.toLowerCase())
      : [];
    let basis = parsed.model && !/unknown/i.test(parsed.model) ? `same model (${parsed.model})` : '';
    if (comps.length && parsed.ramGb) {
      const same = comps.filter((l) => l.ramGb === parsed.ramGb && (!parsed.storageGb || l.storageGb === parsed.storageGb));
      if (same.length >= 2) { comps = same; basis += `, ${parsed.ramGb}GB RAM${parsed.storageGb ? ` / ${parsed.storageGb >= 1000 ? parsed.storageGb / 1000 + 'TB' : parsed.storageGb + 'GB'}` : ''}`; }
    }
    if (!comps.length) {
      const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !/^\d+(gb|tb)?$/.test(w));
      comps = pool.filter((l) => words.length && words.every((w) => l.title.toLowerCase().includes(w)));
      basis = comps.length ? `posts whose title matches "${words.join(' ')}"` : '';
    }
    if (!comps.length) return { none: true as const, parsed };
    const prices = comps.map((l) => l.priceEtb).sort((a, b) => a - b);
    const med = median(prices);
    const ratio = p > 0 ? p / med : null;
    const verdict = ratio == null ? null : ratio <= 0.9 ? 'good' : ratio <= 1.05 ? 'fair' : 'high';
    const closest = [...comps].sort((a, b) => Math.abs(a.priceEtb - (p || med)) - Math.abs(b.priceEtb - (p || med))).slice(0, 3);
    return { none: false as const, n: prices.length, min: prices[0], max: prices[prices.length - 1], med, ratio, verdict, basis, closest, conf: confidenceFor(prices.length) };
  }, [text, price, market]);

  const tone = result && !result.none && result.verdict
    ? { good: 'text-emerald-700', fair: 'text-slate-900', high: 'text-rose-700' }[result.verdict]
    : 'text-slate-900';

  return (
    <section className={cx('rounded-md border border-slate-900 bg-card', compact ? 'p-4' : 'p-5 sm:p-6')}>
      <div className="flex items-center gap-2">
        <Scale className="h-4 w-4 text-royal" />
        <div className="kicker !text-slate-700">Is this a fair price?</div>
      </div>
      <p className="mt-1 text-[13px] text-slate-500">Saw a laptop somewhere else? Type it in and compare with the real posts in this app.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_9rem]">
        <input className="input" placeholder="e.g. ThinkPad T14 Ryzen 5 16GB 512GB" value={text} onChange={(e) => setText(e.target.value)} aria-label="Laptop" />
        <input className="input num" inputMode="numeric" placeholder="Price, e.g. 62000" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Price in ETB" />
      </div>
      {result && (
        <div className="mt-4 animate-rise border-t border-slate-200 pt-4">
          {result.none ? (
            <p className="text-sm text-slate-600">No posts for that laptop yet{result.parsed.model && !/unknown/i.test(result.parsed.model) ? ` (read it as ${result.parsed.brand} ${result.parsed.model})` : ''}. Try fewer words, like just the model name.</p>
          ) : (
            <>
              {result.verdict ? (
                <div className={cx('font-display text-2xl font-semibold leading-tight tracking-tight', tone)}>
                  {result.verdict === 'good' && `Good price: ${Math.round((1 - result.ratio!) * 100)}% under the usual.`}
                  {result.verdict === 'fair' && 'Fair: about the usual price.'}
                  {result.verdict === 'high' && `High: ${Math.round((result.ratio! - 1) * 100)}% over the usual. Negotiate.`}
                </div>
              ) : (
                <div className="font-display text-2xl font-semibold tracking-tight text-slate-900">Usual price: {etb(result.med)}</div>
              )}
              <div className="num mt-3 grid grid-cols-3 gap-3 text-sm">
                <div><div className="kicker">Lowest</div><div className="mt-0.5 font-semibold">{etb(result.min)}</div></div>
                <div><div className="kicker">Usual</div><div className="mt-0.5 font-semibold">{etb(result.med)}</div></div>
                <div><div className="kicker">Highest</div><div className="mt-0.5 font-semibold">{etb(result.max)}</div></div>
              </div>
              <p className="mt-2 text-xs text-slate-500">Based on {result.n} post{result.n === 1 ? '' : 's'}, {result.basis}. Confidence: {result.conf.toLowerCase()}{result.conf === 'Low' ? ', so treat this as a rough guide' : ''}.</p>
              <ul className="mt-3 space-y-1 text-[13px]">
                {result.closest.map((l) => (
                  <li key={l.id} className="flex items-baseline justify-between gap-3">
                    <button className="link-u min-w-0 truncate text-left text-slate-700" onClick={() => ui.openListing(l.id)}>{l.title}</button>
                    <span className="num shrink-0 font-medium">{etb(l.priceEtb)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
