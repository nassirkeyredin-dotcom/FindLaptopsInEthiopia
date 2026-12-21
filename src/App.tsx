import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell, Bot, Calculator, ChevronsLeft, ChevronsRight, Database, GitCompare, LayoutDashboard,
  Menu, Search, Settings as SettingsIcon, Star, Users, Scale, MoreHorizontal,
} from 'lucide-react';
import { LogOut } from 'lucide-react';
import { logout } from './components/LoginGate';
import type { Page } from './types';
import { useStore } from './lib/store';
import { UiCtx, type UiApi } from './lib/hooks';
import { hasGemini } from './lib/aiKey';
import { relTime } from './lib/format';
import { cx, Modal, Toggle } from './components/ui';
import { ExportDialog } from './components/ExportDialog';
import { UpdateLinkDialog } from './components/UpdateLinkDialog';
import { useFreshCheck } from './lib/freshCheck';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Discover = lazy(() => import('./pages/Discover'));
const BestDeals = lazy(() => import('./pages/BestDeals'));
const PriceComparison = lazy(() => import('./pages/PriceComparison'));
const Sources = lazy(() => import('./pages/Sources'));
const Saved = lazy(() => import('./pages/Saved'));
const Pipeline = lazy(() => import('./pages/Pipeline'));
const Sellers = lazy(() => import('./pages/Sellers'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Alerts = lazy(() => import('./pages/Alerts'));
const Profit = lazy(() => import('./pages/Profit'));
const Assistant = lazy(() => import('./pages/Assistant'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const ListingDetailModal = lazy(() => import('./components/ListingDetailModal').then((m) => ({ default: m.ListingDetailModal })));
const CompareModal = lazy(() => import('./components/CompareModal').then((m) => ({ default: m.CompareModal })));

type NavItem = { id: Page; label: string; hint: string; icon: typeof LayoutDashboard };
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Find & buy',
    items: [
      { id: 'dashboard', label: 'Home', hint: "Today's best and freshest", icon: LayoutDashboard },
      { id: 'discover', label: 'Find laptops', hint: 'Search, filter, best deals', icon: Search },
      { id: 'saved', label: 'My list', hint: 'Saved laptops and buying steps', icon: Star },
      { id: 'compare', label: 'Prices', hint: 'Market prices and charts', icon: Scale },
      { id: 'assistant', label: 'Ask AI', hint: 'Questions and photo check', icon: Bot },
    ],
  },
  {
    title: 'Tools',
    items: [
      { id: 'profit', label: 'Profit calculator', hint: 'Will this flip make money?', icon: Calculator },
      { id: 'sellers', label: 'Sellers', hint: 'Trust tags and notes', icon: Users },
      { id: 'alerts', label: 'Alerts', hint: 'Get told about new matches', icon: Bell },
      { id: 'sources', label: 'Sources & add', hint: 'Live feed, checker, paste a post', icon: Database },
      { id: 'settings', label: 'Settings', hint: 'Budgets, AI key, data', icon: SettingsIcon },
    ],
  },
];
/** Pages shown as a tab of another menu item. */
const PARENT: Partial<Record<Page, Page>> = { best: 'discover', pipeline: 'saved', analytics: 'compare' };
const ALL_PAGES: Page[] = ['dashboard', 'discover', 'best', 'compare', 'analytics', 'sources', 'saved', 'pipeline', 'sellers', 'alerts', 'profit', 'assistant', 'settings'];

const PAGES: Record<Page, React.ComponentType> = {
  dashboard: Dashboard, discover: Discover, best: BestDeals, compare: PriceComparison, sources: Sources,
  saved: Saved, pipeline: Pipeline, sellers: Sellers, analytics: Analytics, alerts: Alerts, profit: Profit,
  assistant: Assistant, settings: SettingsPage,
};

// Plain #name hashes (no "#/"). "settings" is avoided because some hosts reserve it.
const hashFor = (p: Page) => (p === 'settings' ? 'app-settings' : p);
function readHash(): Page {
  const h = window.location.hash.replace(/^#\/?/, '');
  if (h === 'app-settings' || h === 'settings') return 'settings';
  return (ALL_PAGES as string[]).includes(h) ? (h as Page) : 'dashboard';
}

export default function App() {
  const { state, updateSettings, toasts, toast, dialog, closeDialog, liveFeed } = useStore();
  const [page, setPage] = useState<Page>(readHash);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [linkId, setLinkId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [profitListingId, setProfitListingId] = useState<string | null>(null);

  useFreshCheck();

  useEffect(() => {
    const h = () => setPage(readHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  const go = useCallback((p: Page) => {
    window.location.hash = hashFor(p);
    setPage(p);
    setMobileOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const ui = useMemo<UiApi>(() => ({
    page, go,
    openListing: setDetailId,
    openUpdateLink: setLinkId,
    compareIds,
    toggleCompare: (id) => setCompareIds((c) => {
      if (c.includes(id)) return c.filter((x) => x !== id);
      if (c.length >= 5) { toast('You can compare up to 5 laptops', 'error'); return c; }
      return [...c, id];
    }),
    openCompare: () => setCompareOpen(true),
    prefillProfit: (id) => { setProfitListingId(id); go('profit'); },
    profitListingId,
  }), [page, go, compareIds, profitListingId, toast]);

  const unread = state.notifications.filter((n) => !n.read).length;
  const demoCount = state.listings.filter((l) => l.sourceType === 'DEMO').length;
  const PageComp = PAGES[page];

  return (
    <UiCtx.Provider value={ui}>
      <div className="flex min-h-screen bg-slate-50 text-slate-800">
        {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden" onClick={() => setMobileOpen(false)} />}
        <aside
          className={cx(
            'fixed inset-y-0 left-0 z-40 flex flex-col bg-navy text-slate-300 transition-all duration-200',
            collapsed ? 'lg:w-[68px]' : 'lg:w-64',
            mobileOpen ? 'w-64 translate-x-0' : 'w-64 -translate-x-full lg:translate-x-0',
          )}
        >
          <div className="flex h-16 items-center gap-2 border-b border-white/10 px-4">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-royal font-bold text-white">ET</div>
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <div className="truncate text-sm font-semibold text-white">Laptop Deal Finder</div>
                <div className="text-[10px] text-slate-400">Ethiopia · ETB</div>
              </div>
            )}
          </div>
          <nav className="flex-1 overflow-y-auto p-2">
            {NAV_GROUPS.map((g) => (
              <div key={g.title} className="mb-3">
                {!collapsed && <div className="px-3 pb-1 pt-2 text-[11px] font-semibold text-slate-500">{g.title}</div>}
                <div className="space-y-0.5">
                  {g.items.map(({ id, label, hint, icon: Icon }) => {
                    const active = page === id || PARENT[page] === id;
                    return (
                      <button
                        key={id}
                        onClick={() => go(id)}
                        title={collapsed ? `${label}: ${hint}` : undefined}
                        className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors', active ? 'bg-royal text-white' : 'hover:bg-white/5 hover:text-white')}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && (
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{label}</span>
                            {g.title === 'Find & buy' && <span className={cx('block truncate text-[11px]', active ? 'text-blue-100' : 'text-slate-500')}>{hint}</span>}
                          </span>
                        )}
                        {!collapsed && id === 'alerts' && unread > 0 && (
                          <span className="ml-auto rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{unread}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="border-t border-white/10 p-2">
            {!collapsed && (
              <div className="mb-2 space-y-1 px-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className={cx('h-2 w-2 rounded-full', hasGemini(state.settings) ? 'bg-emerald-400' : 'bg-amber-400')} />
                  Gemini: {hasGemini(state.settings) ? 'key configured' : 'local fallback'}
                </div>
                <button className="flex items-center gap-1.5 text-left hover:text-white" onClick={() => go('sources')}>
                  <span className={cx('h-2 w-2 shrink-0 rounded-full', liveFeed.state === 'ok' ? 'bg-emerald-400' : liveFeed.state === 'loading' ? 'bg-blue-400' : 'bg-slate-500')} />
                  {liveFeed.state === 'ok'
                    ? `Live feed: ${liveFeed.count} listings, fetched ${relTime(liveFeed.generatedAt)}`
                    : liveFeed.state === 'loading' ? 'Live feed: loading…' : 'Live feed: not available'}
                </button>
              </div>
            )}
            <div className="mb-1 flex gap-1 sm:hidden">
              {compareIds.length > 0 && (
                <button className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs text-white" onClick={() => { setMobileOpen(false); setCompareOpen(true); }}>
                  <GitCompare className="h-4 w-4" /> Compare ({compareIds.length})
                </button>
              )}
              <button className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs text-white" onClick={logout}>
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
            <button className="hidden w-full items-center justify-center rounded-lg py-2 hover:bg-white/5 lg:flex" onClick={() => setCollapsed((c) => !c)} title="Collapse sidebar">
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            </button>
          </div>
        </aside>

        <div className={cx('flex min-w-0 flex-1 flex-col transition-all duration-200', collapsed ? 'lg:pl-[68px]' : 'lg:pl-64')}>
          <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur sm:h-16 sm:gap-3 sm:px-4">
            <button className="btn btn-ghost hidden sm:inline-flex lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-royal text-xs font-bold text-white sm:hidden">ET</div>
            <div className="hidden text-sm font-semibold text-slate-900 sm:block">Ethiopia Laptop Deal Finder</div>
            <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
              <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs sm:text-sm" role="group" aria-label="Posted within">
                {([[12, '12h'], [24, '24h'], [0, 'All']] as const).map(([h, label]) => (
                  <button key={h} type="button" aria-pressed={(state.settings.freshWindowHours ?? 0) === h}
                    className={cx('rounded-md px-2.5 py-1 font-medium transition', (state.settings.freshWindowHours ?? 0) === h ? 'bg-royal text-white shadow-sm' : 'text-slate-600 hover:text-slate-900')}
                    title={h ? `Only posts from the last ${h} hours` : 'All unsold posts from the last 30 days'}
                    onClick={() => updateSettings({ freshWindowHours: h })}>{label}</button>
                ))}
              </div>
              <Toggle checked={state.settings.addisOnly} onChange={(v) => updateSettings({ addisOnly: v })} label={<span className="text-xs sm:text-sm"><span className="sm:hidden">Addis</span><span className="hidden sm:inline">Addis Ababa only</span></span>} />
              {compareIds.length > 0 && (
                <button className="btn btn-secondary btn-sm hidden sm:inline-flex" onClick={() => setCompareOpen(true)}>
                  <GitCompare className="h-3.5 w-3.5" /> Compare ({compareIds.length})
                </button>
              )}
              <button className="relative rounded-lg p-2 hover:bg-slate-100" onClick={() => go('alerts')} aria-label="Notifications">
                <Bell className="h-5 w-5 text-slate-600" />
                {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}
              </button>
              <button className="hidden rounded-lg p-2 hover:bg-slate-100 sm:block" onClick={logout} aria-label="Sign out" title="Sign out">
                <LogOut className="h-5 w-5 text-slate-600" />
              </button>
            </div>
          </header>

          {demoCount > 0 && (
            <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">
              {demoCount} of {state.listings.length} listings are <b>DEMO</b> sample data, not real offers. Add real ones in{' '}
              <button className="font-semibold underline" onClick={() => go('sources')}>Marketplace Sources</button>, or remove DEMO data in{' '}
              <button className="font-semibold underline" onClick={() => go('settings')}>Settings</button>.
            </div>
          )}

          <main className="mx-auto w-full max-w-[1400px] flex-1 p-3 pb-24 sm:p-6 sm:pb-6">
            <Suspense fallback={<div className="p-10 text-center text-sm text-slate-400">Loading…</div>}>
              <PageComp />
            </Suspense>
          </main>
        </div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur sm:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Main">
        <div className="grid grid-cols-5">
          {([...NAV_GROUPS[0].items.slice(0, 4), null] as (NavItem | null)[]).map((it) => {
            const active = it ? page === it.id || PARENT[page] === it.id : !NAV_GROUPS[0].items.slice(0, 4).some((x) => page === x.id || PARENT[page] === x.id);
            const Icon = it ? it.icon : MoreHorizontal;
            return (
              <button key={it?.id ?? 'more'} type="button" onClick={() => (it ? go(it.id) : setMobileOpen(true))}
                className={cx('relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', active ? 'text-royal' : 'text-slate-500')}>
                <Icon className="h-5 w-5" />
                {it ? it.label.replace('Find laptops', 'Find') : 'More'}
                {!it && compareIds.length > 0 && <span className="absolute right-4 top-1.5 rounded-full bg-royal px-1 text-[9px] text-white">{compareIds.length}</span>}
              </button>
            );
          })}
        </div>
      </nav>

      <Suspense fallback={null}>
        {detailId && <ListingDetailModal listingId={detailId} onClose={() => setDetailId(null)} />}
        {compareOpen && <CompareModal open={compareOpen} onClose={() => setCompareOpen(false)} />}
      </Suspense>
      <UpdateLinkDialog listingId={linkId} onClose={() => setLinkId(null)} />

      <Modal open={dialog?.kind === 'confirm'} onClose={() => { if (dialog?.kind === 'confirm') dialog.resolve(false); closeDialog(); }} title="Please confirm"
        footer={<>
          <button className="btn btn-secondary" onClick={() => { if (dialog?.kind === 'confirm') dialog.resolve(false); closeDialog(); }}>Cancel</button>
          <button className="btn btn-danger" autoFocus onClick={() => { if (dialog?.kind === 'confirm') dialog.resolve(true); closeDialog(); }}>Yes, continue</button>
        </>}>
        <p className="text-sm text-slate-700">{dialog?.kind === 'confirm' ? dialog.text : ''}</p>
      </Modal>
      {dialog?.kind === 'export' && <ExportDialog name={dialog.name} content={dialog.content} mime={dialog.mime} onClose={closeDialog} />}

      <div className="fixed bottom-4 right-4 z-[60] space-y-2">
        {toasts.map((t) => (
          <div key={t.id} className={cx('rounded-lg px-4 py-2 text-sm text-white shadow-lg', t.tone === 'error' ? 'bg-rose-600' : t.tone === 'success' ? 'bg-emerald-600' : 'bg-slate-800')}>
            {t.text}
          </div>
        ))}
      </div>
    </UiCtx.Provider>
  );
}
