import { useEffect, useState, type ReactNode } from 'react';
import { Laptop, X } from 'lucide-react';
import type { SourceType, TrustTag, Verification } from '../types';
import type { DealLabel } from '../lib/scoring';
import { hashColor, initials } from '../lib/format';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

const SOURCE_STYLE: Record<SourceType, { cls: string; text: string; tip: string }> = {
  LIVE_VERIFIED: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', text: 'LIVE', tip: 'Read from the original public post by the live fetcher, or opened and confirmed by you, at the "last checked" time. The item may have sold since.' },
  WEB_SNIPPET: { cls: 'bg-sky-50 text-sky-700 border-sky-200', text: 'WEB SNIPPET', tip: 'Copied from a search result or snippet, not the post itself. May be outdated.' },
  IMPORTED: { cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', text: 'IMPORTED', tip: 'Pasted text or CSV import. Not checked against the live post.' },
  MANUAL: { cls: 'bg-slate-100 text-slate-700 border-slate-300', text: 'MANUAL', tip: 'Entered by hand in this app.' },
  DEMO: { cls: 'bg-amber-50 text-amber-800 border-amber-300', text: 'DEMO', tip: 'Illustrative sample data bundled with the app. Not a real listing.' },
};

export function SourceBadge({ type }: { type: SourceType }) {
  const s = SOURCE_STYLE[type];
  return (
    <span title={s.tip} className={cx('inline-flex items-center rounded-[3px] border px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-[0.08em]', s.cls)}>
      {s.text}
    </span>
  );
}

export function FreshBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-[3px] bg-royal px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-[0.08em] text-on-accent" title="Posted less than 5 hours ago">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> Fresh &lt;5h
    </span>
  );
}

const LABEL_STYLE: Record<DealLabel, string> = {
  Excellent: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  Good: 'bg-blue-100 text-blue-800 ring-blue-300',
  Fair: 'bg-amber-100 text-amber-800 ring-amber-300',
  Overpriced: 'bg-rose-100 text-rose-800 ring-rose-300',
};

export function ScoreBadge({ score, label, size = 'md' }: { score: number; label: DealLabel; size?: 'sm' | 'md' }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full font-semibold ring-1', LABEL_STYLE[label], size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs')}>
      <span className="tabular-nums">{score}</span>
      <span className="opacity-70">·</span>
      {label}
    </span>
  );
}

const TRUST_STYLE: Record<TrustTag, string> = {
  Trusted: 'bg-emerald-100 text-emerald-800',
  'Regular Seller': 'bg-blue-100 text-blue-800',
  'New Seller': 'bg-slate-100 text-slate-700',
  'Needs Verification': 'bg-amber-100 text-amber-800',
  Avoid: 'bg-rose-100 text-rose-800',
};

export function TrustBadge({ trust }: { trust: TrustTag }) {
  return <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', TRUST_STYLE[trust])}>{trust}</span>;
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: hashColor(name), fontSize: size * 0.38 }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

export function LaptopImage({ src, brand, className }: { src?: string | null; brand: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (src && !failed) {
    return <img src={src} alt={brand} onError={() => setFailed(true)} className={cx('object-cover', className)} loading="lazy" />;
  }
  return (
    <div className={cx('flex flex-col items-center justify-center bg-surface text-slate-400', className)}>
      <Laptop className="h-10 w-10" strokeWidth={1.3} />
      <span className="mt-1 text-[10px] font-medium uppercase tracking-wider">{brand} · no photo</span>
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide, footer }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: 'md' | 'lg' | 'xl'; footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const w = wide === 'xl' ? 'max-w-6xl' : wide === 'lg' ? 'max-w-4xl' : 'max-w-lg';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/55 backdrop-blur-sm sm:items-start sm:p-4" onMouseDown={onClose}>
      <div className={cx('card mt-10 w-full animate-rise rounded-b-none shadow-2xl sm:my-8 sm:rounded-md', w)} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4">
          <div className="font-display text-lg font-semibold leading-snug tracking-tight text-slate-900">{title}</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-4 sm:p-6">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Kpi({ label, value, sub, onClick }: {
  label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: string; onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={cx('min-w-0 text-left', onClick && 'group')}>
      <div className="kicker">{label}</div>
      <div className={cx('num mt-1 font-display text-3xl font-semibold leading-none tracking-tight text-slate-900 sm:text-4xl', onClick && 'transition-colors group-hover:text-royal')}>{value}</div>
      {sub && <div className="mt-1.5 text-xs text-slate-500">{sub}</div>}
    </Tag>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 px-6 py-12 text-center">
      <div className="font-display text-xl font-semibold text-slate-800">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-slate-900 pb-4 sm:mb-8">
      <div className="min-w-0">
        <h1 className="font-display text-[34px] font-semibold leading-[1.05] tracking-tight text-slate-900 sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm text-slate-500 sm:text-[15px]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({ tone = 'amber', children }: { tone?: 'amber' | 'blue' | 'rose' | 'emerald'; children: ReactNode }) {
  const t = {
    amber: 'border-amber-200 bg-amber-50 text-amber-900', blue: 'border-blue-200 bg-blue-50 text-blue-900',
    rose: 'border-rose-200 bg-rose-50 text-rose-900', emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  };
  return <div className={cx('rounded-lg border px-3 py-2 text-sm', t[tone])}>{children}</div>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-royal' : 'bg-slate-300')}
      >
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      {label}
    </label>
  );
}

const VERIFY_STYLE: Record<Verification['status'], { cls: string; text: string }> = {
  verified: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', text: '✓ Price checked' },
  price_unclear: { cls: 'bg-amber-50 text-amber-800 border-amber-300', text: '⚠ Price unclear' },
  price_changed: { cls: 'bg-blue-50 text-blue-700 border-blue-200', text: '↻ Price changed' },
  sold: { cls: 'bg-rose-50 text-rose-700 border-rose-200', text: '✗ Sold' },
  link_dead: { cls: 'bg-rose-50 text-rose-700 border-rose-200', text: '✗ Post gone' },
  unchecked: { cls: 'bg-slate-50 text-slate-600 border-slate-200', text: 'Not re-checked' },
};

export function VerifyBadge({ v }: { v?: Verification }) {
  if (!v) return null;
  const st = VERIFY_STYLE[v.status];
  const tip = [v.priceEvidence ? `From the post: "${v.priceEvidence}"` : '', ...(v.notes ?? [])].filter(Boolean).join('\n');
  return <span title={tip || undefined} className={cx('inline-flex items-center rounded-[3px] border px-1.5 py-[1px] text-[9.5px] font-semibold', st.cls)}>{st.text}</span>;
}

/** Small tab bar used to group related pages (e.g. Saved + Buying pipeline). */
export function PageTabs({ tabs, active, onPick }: { tabs: { id: string; label: string }[]; active: string; onPick: (id: string) => void }) {
  return (
    <div className="mb-4 flex gap-5 text-sm">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onPick(t.id)}
          className={cx('-mb-px border-b-2 pb-1 font-medium transition-colors', active === t.id ? 'border-royal text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
