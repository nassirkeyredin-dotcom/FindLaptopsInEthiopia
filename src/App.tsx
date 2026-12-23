import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell, Bot, Calculator, ChevronsLeft, ChevronsRight, Database, GitCompare, LayoutDashboard,
  Menu, Search, Settings as SettingsIcon, Star, Users, Scale, MoreHorizontal, Sun, Moon,
} from 'lucide-react';
import { Newspaper } from 'lucide-react';
import { useTheme } from './lib/theme';
import { LogOut } from 'lucide-react';
import { logout } from './components/LoginGate';
import type { Page } from './types';
import { useStore } from './lib/store';
import { UiCtx, type UiApi } from './lib/hooks';
import { hasGemini } from './lib/aiKey';
import { relTime } from './lib/format';
import { cx, Modal } from './components/ui';
import { ExportDialog } from './components/ExportDialog';
import { UpdateLinkDialog } from './components/UpdateLinkDialog';
import { useFreshCheck } from './lib/freshCheck';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const DealHunter = lazy(() => import('./pages/DealHunter'));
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
      { id: 'dashboard', label: 'Deal Hunter', hint: 'Matches, review queue, all posts', icon: LayoutDashboard },
      { id: 'discover', label: 'Find laptops', hint: 'Search, filter, best deals', icon: Search },
      { id: 'saved', label: 'My list', hint: 'Saved laptops and buying steps', icon: Star },
      { id: 'compare', label: 'Prices', hint: 'Market prices and charts', icon: Scale },
      { id: 'assistant', label: 'Ask AI', hint: 'Questions and photo check', icon: Bot },
    ],
  },
  {
    title: 'Tools',
    items: [
      { id: 'brief', label: 'Daily brief', hint: 'Deal of the day, price ladder, drops', icon: Newspaper },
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
const ALL_PAGES: Page[] = ['dashboard', 'discover', 'best', 'compare', 'analytics', 'sources', 'saved', 'pipeline', 'sellers', 'alerts', 'profit', 'assistant', 'settings', 'brief'];

const PAGES: Record<Page, React.ComponentType> = {
  dashboard: DealHunter, brief: Dashboard, discover: Discover, best: BestDeals, compare: PriceComparison, sources: Sources,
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
  const theme = useTheme();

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

  const fw = state.settings.freshWindowHours ?? 0;
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <UiCtx.Provider value={ui}>
      <div className="flex min-h-screen bg-paper text-slate-800">
        {mobileOpen && <div className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[2px] lg:hidden" onClick={() => setMobileOpen(false)} />}
        <aside
          className={cx(
            'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-paper transition-[width,transform] duration-200',
            collapsed ? 'lg:w-[72px]' : 'lg:w-64',
            mobileOpen ? 'w-72 translate-x-0 shadow-2xl' : 'w-72 -translate-x-full lg:translate-x-0',
          )}
        >
          <div className={cx('flex h-16 items-center border-b border-slate-200', collapsed ? 'justify-center px-2' : 'px-5')}>
            {collapsed ? (
              <span className="font-display text-2xl font-black italic leading-none text-royal">L</span>
            ) : (
              <div className="min-w-0 leading-none">
                <div className="font-display text-[22px] font-semibold tracking-tight text-slate-900">Deal <span className="italic text-royal">Hunter</span></div>
                <div className="kicker mt-1 !text-[9.5px]">Addis Ababa · prices in ETB</div>
              </div>
            )}
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-4">
            {NAV_GROUPS.map((g, gi) => (
              <div key={g.title} className={cx(gi > 0 && 'mt-5 border-t border-slate-200 pt-4')}>
                {!collapsed && <div className="kicker mb-2 px-2">{g.title}</div>}
                <div className="space-y-px">
                  {g.items.map(({ id, label, hint, icon: Icon }) => {
                    const active = page === id || PARENT[page] === id;
                    return (
                      <button
                        key={id}
                        onClick={() => go(id)}
                        title={collapsed ? `${label}: ${hint}` : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={cx(
                          'group relative flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors',
                          collapsed && 'justify-center',
                          active ? 'bg-card text-slate-900' : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900',
                        )}
                      >
                        <span className={cx('absolute inset-y-1.5 left-0 w-[3px] rounded-full transition-colors', active ? 'bg-royal' : 'bg-transparent')} />
                        <Icon className={cx('h-[18px] w-[18px] shrink-0', active ? 'text-royal' : 'text-slate-400 group-hover:text-slate-700')} strokeWidth={1.75} />
                        {!collapsed && (
                          <span className="min-w-0 flex-1">
                            <span className={cx('block truncate', active && 'font-semibold')}>{label}</span>
                            {g.title === 'Find & buy' && <span className="block truncate text-[11.5px] text-slate-500">{hint}</span>}
                          </span>
                        )}
                        {!collapsed && id === 'alerts' && unread > 0 && (
                          <span className="ml-auto rounded-full bg-royal px-1.5 text-[10px] font-bold text-on-accent">{unread}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="border-t border-slate-200 p-3">
            {!collapsed && (
              <div className="mb-3 space-y-1.5 px-2 text-[11.5px] text-slate-500">
                <button className="flex items-start gap-2 text-left hover:text-slate-900" onClick={() => go('sources')}>
                  <span className={cx('mt-1 h-2 w-2 shrink-0 rounded-full', liveFeed.state === 'ok' ? 'bg-emerald-500' : liveFeed.state === 'loading' ? 'bg-amber-400' : 'bg-slate-400')} />
                  {liveFeed.state === 'ok'
                    ? `${liveFeed.count} posts tracked · updated ${relTime(liveFeed.generatedAt)}`
                    : liveFeed.state === 'loading' ? 'Loading live feed…' : 'Live feed not available'}
                </button>
                <div className="flex items-center gap-2">
                  <span className={cx('h-2 w-2 rounded-full', hasGemini(state.settings) ? 'bg-emerald-500' : 'bg-slate-400')} />
                  AI: {hasGemini(state.settings) ? 'Gemini connected' : 'built-in rules'}
                </div>
              </div>
            )}
            <div className={cx('grid gap-1', collapsed ? 'grid-cols-1' : 'grid-cols-[1fr_1fr_auto]')}>
              <button className="btn btn-ghost justify-start" onClick={theme.toggle} title={theme.dark ? 'Switch to light' : 'Switch to dark'} aria-label="Toggle dark mode">
                {theme.dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{!collapsed && <span>{theme.dark ? 'Light' : 'Dark'}</span>}
              </button>
              {compareIds.length > 0 && (
                <button className={cx('btn btn-ghost justify-start sm:hidden', !collapsed && 'col-span-3 order-first')} onClick={() => { setMobileOpen(false); setCompareOpen(true); }}>
                  <GitCompare className="h-4 w-4" /> Compare ({compareIds.length})
                </button>
              )}
              <button className="btn btn-ghost justify-start whitespace-nowrap" onClick={logout} title="Sign out"><LogOut className="h-4 w-4" />{!collapsed && <span>Sign out</span>}</button>
              <button className="btn btn-ghost hidden lg:inline-flex" onClick={() => setCollapsed((c) => !c)} title={collapsed ? 'Expand menu' : 'Collapse menu'} aria-label="Collapse menu">
                {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </aside>

        <div className={cx('flex min-w-0 flex-1 flex-col transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
          <header className="sticky top-0 z-20 border-b border-slate-200 bg-paper/85 backdrop-blur-md">
            <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-2 px-4 sm:h-16 sm:gap-4 sm:px-8">
              <button className="btn btn-ghost -ml-2 hidden sm:inline-flex lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
              <span className="whitespace-nowrap font-display text-[17px] font-semibold tracking-tight text-slate-900 max-[409px]:hidden sm:hidden">Deal <span className="italic text-royal">Hunter</span></span>
              <span className="font-display text-xl font-black italic leading-none text-royal min-[410px]:hidden">L</span>
              <div className="kicker hidden sm:block">{today}</div>
              <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
                {page !== 'dashboard' && <div className="flex items-center rounded-full border border-slate-300 p-0.5 text-xs sm:text-[13px]" role="group" aria-label="Posted within">
                  {([[12, '12h'], [24, '24h'], [0, 'All']] as const).map(([h, label]) => (
                    <button key={h} type="button" aria-pressed={fw === h}
                      className={cx('rounded-full px-2.5 py-1 font-medium transition-colors sm:px-3', fw === h ? 'bg-slate-900 text-paper' : 'text-slate-600 hover:text-slate-900')}
                      title={h ? `Only posts from the last ${h} hours` : 'All unsold posts from the last 30 days'}
                      onClick={() => updateSettings({ freshWindowHours: h })}>{label}</button>
                  ))}
                </div>}
                <button type="button" onClick={() => updateSettings({ addisOnly: !state.settings.addisOnly })} aria-pressed={state.settings.addisOnly}
                  title={state.settings.addisOnly ? 'Showing Addis Ababa only. Tap to include other cities.' : 'Showing all cities. Tap for Addis Ababa only.'}
                  className={cx('whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors sm:px-3 sm:text-[13px]', state.settings.addisOnly ? 'border-royal text-royal' : 'border-slate-300 text-slate-500')}>
                  {state.settings.addisOnly ? 'Addis Ababa' : 'All cities'}
                </button>
                {compareIds.length > 0 && (
                  <button className="btn btn-secondary btn-sm hidden sm:inline-flex" onClick={() => setCompareOpen(true)}>
                    <GitCompare className="h-3.5 w-3.5" /> Compare ({compareIds.length})
                  </button>
                )}
                <button className="relative hidden rounded-full p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:block" onClick={() => go('alerts')} aria-label="Notifications">
                  <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-royal ring-2 ring-paper" />}
                </button>
                <button className="rounded-full p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:hidden" onClick={theme.toggle} aria-label="Toggle dark mode">
                  {theme.dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>
          </header>

          {demoCount > 0 && (
            <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900 sm:px-8">
              {demoCount} of {state.listings.length} listings are <b>DEMO</b> sample data, not real offers. Add real ones in{' '}
              <button className="font-semibold underline" onClick={() => go('sources')}>Sources</button>, or remove DEMO data in{' '}
              <button className="font-semibold underline" onClick={() => go('settings')}>Settings</button>.
            </div>
          )}

          <main key={page} className="mx-auto w-full max-w-[1320px] flex-1 animate-rise px-4 pb-28 pt-5 sm:px-8 sm:pb-12 sm:pt-8">
            <Suspense fallback={<div className="p-10 text-center text-sm text-slate-400">Loading…</div>}>
              <PageComp />
            </Suspense>
          </main>
        </div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-paper/95 backdrop-blur-md sm:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Main">
        <div className="grid grid-cols-5">
          {([...NAV_GROUPS[0].items.slice(0, 4), null] as (NavItem | null)[]).map((it) => {
            const active = it ? page === it.id || PARENT[page] === it.id : !NAV_GROUPS[0].items.slice(0, 4).some((x) => page === x.id || PARENT[page] === x.id);
            const Icon = it ? it.icon : MoreHorizontal;
            return (
              <button key={it?.id ?? 'more'} type="button" onClick={() => (it ? go(it.id) : setMobileOpen(true))}
                className={cx('relative flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] font-medium transition-colors', active ? 'text-slate-900' : 'text-slate-500')}>
                <span className={cx('absolute inset-x-5 top-0 h-[2px] rounded-full', active ? 'bg-royal' : 'bg-transparent')} />
                <Icon className={cx('h-5 w-5', active && 'text-royal')} strokeWidth={1.75} />
                {it ? it.label.replace('Find laptops', 'Find') : 'More'}
                {!it && compareIds.length > 0 && <span className="absolute right-3 top-1.5 rounded-full bg-royal px-1 text-[9px] text-on-accent">{compareIds.length}</span>}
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

      <div className="fixed bottom-20 right-4 z-[60] space-y-2 sm:bottom-4">
        {toasts.map((t) => (
          <div key={t.id} className={cx('animate-rise rounded-md px-4 py-2.5 text-sm shadow-lg', t.tone === 'error' ? 'bg-rose-600 text-white' : t.tone === 'success' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-paper')}>
            {t.text}
          </div>
        ))}
      </div>
    </UiCtx.Provider>
  );
}
