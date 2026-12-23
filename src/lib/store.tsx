import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AlertRule, AppNotification, Listing, LiveFeedStatus, Seller, Settings, SourceType } from '../types';
import { SOURCE_TYPES } from '../types';
import { DEFAULT_SETTINGS } from './defaults';
import { demoListings, demoSellers } from '../data/demo';
import { uid } from './format';

const STORAGE_KEY = 'eldf:state:v1';

/** When this browser last opened the app (read once at start, then set to now). Used for "New since your last visit". */
export const PREV_VISIT: number | null = (() => {
  try {
    const raw = localStorage.getItem('eldf-last-visit');
    localStorage.setItem('eldf-last-visit', new Date().toISOString());
    return raw ? +new Date(raw) : null;
  } catch { return null; }
})();
export const isNewSinceVisit = (l: { addedAt: string; postedAt: string }) =>
  PREV_VISIT != null && +new Date(l.addedAt) > PREV_VISIT && +new Date(l.postedAt) > PREV_VISIT - 86400_000;

export interface AppState {
  version: 1;
  listings: Listing[];
  sellers: Seller[];
  alertRules: AlertRule[];
  notifications: AppNotification[];
  settings: Settings;
}

export { DEFAULT_SETTINGS };

function freshState(): AppState {
  return {
    version: 1,
    listings: [],
    sellers: [],
    alertRules: [
      {
        id: 'rule-default', name: 'Fresh ThinkPads under ETB 30k', enabled: true,
        brand: 'Lenovo', maxPriceEtb: 30000, freshOnly: true, createdAt: new Date().toISOString(),
      },
    ],
    notifications: [],
    settings: DEFAULT_SETTINGS,
  };
}

/** Validates and repairs a stored state. Returns the repaired state and a list of fixes made. */
export function repairState(raw: unknown): { state: AppState; fixes: string[] } {
  const fixes: string[] = [];
  const base = freshState();
  if (!raw || typeof raw !== 'object') return { state: base, fixes: ['Stored data unreadable; started fresh with DEMO data.'] };
  const r = raw as Partial<AppState>;
  const arr = <T,>(v: unknown, name: string): T[] => {
    if (Array.isArray(v)) return v as T[];
    fixes.push(`${name} missing or invalid; reset.`);
    return [];
  };
  let listings = arr<Listing>(r.listings, 'listings');
  const before = listings.length;
  listings = listings.filter(
    (l) => l && typeof l.id === 'string' && typeof l.priceEtb === 'number' && l.priceEtb > 0 && typeof l.brand === 'string',
  ).map((l) => ({
    ...l,
    sourceType: (SOURCE_TYPES as string[]).includes(l.sourceType) ? l.sourceType : ('MANUAL' as SourceType),
    city: l.city || 'Addis Ababa',
    postedAt: isNaN(Date.parse(l.postedAt)) ? new Date().toISOString() : l.postedAt,
    addedAt: isNaN(Date.parse(l.addedAt)) ? new Date().toISOString() : l.addedAt,
    ramGb: Number(l.ramGb) || 0,
    storageGb: Number(l.storageGb) || 0,
  }));
  if (listings.length !== before) fixes.push(`Removed ${before - listings.length} broken listing(s).`);
  const ids = new Set<string>();
  listings = listings.filter((l) => (ids.has(l.id) ? (fixes.push(`Removed duplicate id ${l.id}.`), false) : ids.add(l.id)));
  const sellers = arr<Seller>(r.sellers, 'sellers').filter((s) => s && s.id && s.name)
    .map((s) => ({ ...s, history: Array.isArray(s.history) ? s.history : [], notes: s.notes ?? '' }));
  // Make sure every listing points at a seller record.
  for (const l of listings) {
    if (!sellers.find((s) => s.id === l.sellerId)) {
      sellers.push({ id: l.sellerId || uid('seller'), name: l.sellerName || 'Unknown seller', platform: l.platform, trust: 'New Seller', notes: '', history: [] });
      fixes.push(`Recreated missing seller "${l.sellerName}".`);
    }
  }
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(r.settings ?? {}) };
  if (!r.settings?.demoMigratedV2) {
    // v2: DEMO data is no longer loaded by default. Drop the old bundled DEMO records once.
    const n = listings.length;
    listings = listings.filter((l) => l.sourceType !== 'DEMO');
    for (let k = sellers.length - 1; k >= 0; k--) if (sellers[k].id.startsWith('demo-seller')) sellers.splice(k, 1);
    if (n !== listings.length) fixes.push(`Removed ${n - listings.length} old DEMO listing(s).`);
    settings.demoMigratedV2 = true;
  }
  if (!r.settings?.budgetsV3) {
    settings.budgets = DEFAULT_SETTINGS.budgets;
    settings.budgetsV3 = true;
    fixes.push('Budget tiers updated to 10–15k, 15–20k, 20–30k, 30–40k, 40k+.');
  }
  if (!Array.isArray(settings.budgets) || !settings.budgets.length) {
    settings.budgets = DEFAULT_SETTINGS.budgets;
    fixes.push('Budgets reset to defaults.');
  }
  return {
    state: {
      version: 1,
      listings,
      sellers,
      alertRules: Array.isArray(r.alertRules) ? r.alertRules : [],
      notifications: Array.isArray(r.notifications) ? r.notifications.slice(0, 200) : [],
      settings,
    },
    fixes,
  };
}

function load(): AppState {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (!s) return freshState();
    return repairState(JSON.parse(s)).state;
  } catch {
    return freshState();
  }
}

export interface Toast { id: string; text: string; tone: 'info' | 'success' | 'error' }

/** In-page dialogs. Used instead of window.confirm and file downloads, which sandboxed previews block. */
export type Dialog =
  | { kind: 'confirm'; text: string; resolve: (ok: boolean) => void }
  | { kind: 'export'; name: string; content: string; mime: string }
  | null;

interface StoreApi {
  state: AppState;
  now: number;
  addListings: (ls: Listing[]) => void;
  updateListing: (id: string, patch: Partial<Listing>) => void;
  removeListing: (id: string) => void;
  upsertSeller: (s: Seller) => void;
  ensureSeller: (name: string, platform: Listing['platform']) => string;
  setAlertRules: (rules: AlertRule[]) => void;
  addNotifications: (n: AppNotification[]) => void;
  setNotifications: (n: AppNotification[]) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  replaceState: (s: AppState) => void;
  resetAll: () => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  toasts: Toast[];
  dialog: Dialog;
  ask: (text: string) => Promise<boolean>;
  exportFile: (name: string, content: string, mime?: string) => void;
  closeDialog: () => void;
  liveFeed: LiveFeedStatus;
  loadLiveFeed: (opts?: { quiet?: boolean }) => Promise<number | null>;
  loadDemo: () => void;
}

const Ctx = createContext<StoreApi | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(load);
  const [now, setNow] = useState(Date.now());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [liveFeed, setLiveFeed] = useState<LiveFeedStatus>({ url: '', state: 'idle' });
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* quota exceeded: ignore, state stays in memory */
    }
  }, [state]);

  // Tick once a minute so relative times and FRESH badges stay correct.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = uid('t');
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const loadLiveFeed = useCallback(async (opts?: { quiet?: boolean }) => {
    const url = stateRef.current.settings.liveFeedUrl || DEFAULT_SETTINGS.liveFeedUrl;
    setLiveFeed((f) => (opts?.quiet && f.state === 'ok' ? f : { ...f, url, state: 'loading' })); // background refreshes don't flash "Loading"
    try {
      // A unique query string gets past GitHub Pages' 10-minute cache, so a press always sees the newest scan.
      const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-store' });
      if (res.status === 404) { setLiveFeed({ url, state: 'missing', error: 'No live listings file found yet. The scheduled fetcher has not run for this copy of the app.' }); return null; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { generatedAt?: string; sources?: LiveFeedStatus['sources']; listings?: Listing[]; verification?: Record<string, number>; review?: LiveFeedStatus['review'] };
      let addedCount = 0;
      const incoming = (Array.isArray(data.listings) ? data.listings : [])
        .filter((l) => l && typeof l.id === 'string' && typeof l.priceEtb === 'number' && l.priceEtb > 0 && l.postUrl);
      setState((s) => {
        const byId = new Map(s.listings.map((l) => [l.id, l]));
        // Shops that post often are tagged "Regular Seller"; a tag you set yourself is never changed.
        const postsBy = new Map<string, number>();
        for (const l of incoming) postsBy.set(l.sellerId, (postsBy.get(l.sellerId) ?? 0) + 1);
        const autoTag = (id: string) => ((postsBy.get(id) ?? 0) >= 8 ? 'Regular Seller' : 'New Seller') as Seller['trust'];
        const sellers = s.sellers.map((x) => (x.autoTrust !== false && x.notes === 'Telegram channel read by the live fetcher.' && (x.trust === 'New Seller' || x.trust === 'Regular Seller') && postsBy.has(x.id)
          ? { ...x, trust: autoTag(x.id), autoTrust: true } : x));
        for (const l of incoming) {
          if (!sellers.some((x) => x.id === l.sellerId)) {
            sellers.push({ id: l.sellerId, name: l.sellerName, platform: l.platform, trust: autoTag(l.sellerId), autoTrust: true, notes: 'Telegram channel read by the live fetcher.', history: [{ date: new Date().toISOString(), text: 'First seen in live feed.' }] });
          }
        }
        const merged = incoming.map((l) => {
          const old = byId.get(l.id);
          if (!old) return l;
          // Keep what the user did with it.
          let priceHistory = l.priceHistory ?? old.priceHistory;
          const misread = l.verification?.struckPrices?.includes(old.priceEtb); // old value was a crossed-out price
          if (misread) priceHistory = l.priceHistory?.filter((p) => !l.verification!.struckPrices!.includes(p.priceEtb));
          else if (old.priceEtb !== l.priceEtb && !(priceHistory ?? []).some((p) => p.priceEtb === old.priceEtb)) {
            priceHistory = [{ at: old.addedAt, priceEtb: old.priceEtb }, ...(priceHistory ?? [{ at: new Date().toISOString(), priceEtb: l.priceEtb }])];
          }
          return { ...l, priceHistory, saved: old.saved, stage: old.stage, notes: old.notes, expectedResaleEtb: old.expectedResaleEtb ?? l.expectedResaleEtb, sourceType: old.sourceType === 'LIVE_VERIFIED' ? l.sourceType : old.sourceType };
        });
        const incomingIds = new Set(incoming.map((l) => l.id));
        const added = merged.filter((l) => !byId.has(l.id));
        addedCount = added.length;
        return {
          ...s,
          sellers,
          listings: [...added, ...s.listings.map((l) => (incomingIds.has(l.id) ? merged.find((m) => m.id === l.id)! : l))],
        };
      });
      setLiveFeed({ url, state: 'ok', generatedAt: data.generatedAt, loadedAt: new Date().toISOString(), count: incoming.length, sources: data.sources, verification: data.verification, lastAdded: addedCount, review: Array.isArray(data.review) ? data.review : [] });
      if (!opts?.quiet) toast(addedCount ? `${addedCount} new post${addedCount === 1 ? '' : 's'} added` : 'Up to date: no new posts since your last check', 'success');
      return addedCount;
    } catch (e) {
      setLiveFeed({ url, state: 'error', error: (e as Error).message });
      if (!opts?.quiet) toast(`Could not load live feed: ${(e as Error).message}`, 'error');
      return null;
    }
  }, [toast]);

  useEffect(() => {
    loadLiveFeed({ quiet: true });
    // Keep the page current on its own: every 5 minutes, and whenever the tab comes back into view.
    const t = setInterval(() => loadLiveFeed({ quiet: true }), 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') loadLiveFeed({ quiet: true }); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [loadLiveFeed]);

  const api = useMemo<StoreApi>(() => ({
    state,
    now,
    toasts,
    toast,
    dialog,
    ask: (text) => new Promise<boolean>((resolve) => setDialog({ kind: 'confirm', text, resolve })),
    exportFile: (name, content, mime = 'text/plain') => setDialog({ kind: 'export', name, content, mime }),
    closeDialog: () => setDialog(null),
    liveFeed,
    loadLiveFeed,
    loadDemo: () => setState((s) => {
      const ids = new Set(s.listings.map((l) => l.id));
      const demo = demoListings().filter((l) => !ids.has(l.id));
      const sellers = [...s.sellers, ...demoSellers().filter((d) => !s.sellers.some((x) => x.id === d.id))];
      return { ...s, sellers, listings: [...s.listings, ...demo] };
    }),
    addListings: (ls) => setState((s) => ({ ...s, listings: [...ls, ...s.listings] })),
    updateListing: (id, patch) =>
      setState((s) => ({ ...s, listings: s.listings.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
    removeListing: (id) => setState((s) => ({ ...s, listings: s.listings.filter((l) => l.id !== id) })),
    upsertSeller: (seller) =>
      setState((s) => ({
        ...s,
        sellers: s.sellers.some((x) => x.id === seller.id)
          ? s.sellers.map((x) => (x.id === seller.id ? seller : x))
          : [...s.sellers, seller],
        listings: s.listings.map((l) => (l.sellerId === seller.id ? { ...l, sellerName: seller.name } : l)),
      })),
    ensureSeller: (name, platform) => {
      const clean = name.trim() || 'Unknown seller';
      const existing = stateRef.current.sellers.find((x) => x.name.toLowerCase() === clean.toLowerCase());
      if (existing) return existing.id;
      const id = uid('seller');
      const seller: Seller = {
        id, name: clean, platform, trust: 'New Seller', notes: '',
        history: [{ date: new Date().toISOString(), text: 'First seen.' }],
      };
      stateRef.current = { ...stateRef.current, sellers: [...stateRef.current.sellers, seller] };
      setState((s) => (s.sellers.some((x) => x.id === id) ? s : { ...s, sellers: [...s.sellers, seller] }));
      return id;
    },
    setAlertRules: (rules) => setState((s) => ({ ...s, alertRules: rules })),
    addNotifications: (n) => setState((s) => ({ ...s, notifications: [...n, ...s.notifications].slice(0, 200) })),
    setNotifications: (n) => setState((s) => ({ ...s, notifications: n })),
    updateSettings: (patch) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } })),
    replaceState: (ns) => setState(ns),
    resetAll: () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ }
      setState(freshState());
    },
  }), [state, now, toasts, toast, dialog, liveFeed, loadLiveFeed]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStore() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useStore must be used inside StoreProvider');
  return c;
}

export { STORAGE_KEY };
