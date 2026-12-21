import { createContext, useContext, useMemo } from 'react';
import type { Page } from '../types';
import { useStore } from './store';
import { inMarket, inScope, scoreAll, type Scored } from './scoring';

/** All listings scored, and the subset inside the current scope (Addis-only toggle). */
export function useScored(): { all: Scored[]; scoped: Scored[]; market: Scored[]; byId: Map<string, Scored> } {
  const { state, now } = useStore();
  return useMemo(() => {
    const all = scoreAll(state.listings, state.sellers, state.settings, now);
    const scoped = all.filter((s) => inScope(s.listing, state.settings, now));
    const market = all.filter((s) => inMarket(s.listing, state.settings));
    return { all, scoped, market, byId: new Map(all.map((s) => [s.listing.id, s])) };
  }, [state.listings, state.sellers, state.settings, now]);
}

export interface UiApi {
  page: Page;
  go: (p: Page) => void;
  openListing: (id: string) => void;
  openUpdateLink: (id: string) => void;
  compareIds: string[];
  toggleCompare: (id: string) => void;
  openCompare: () => void;
  prefillProfit: (id: string) => void;
  profitListingId: string | null;
}

export const UiCtx = createContext<UiApi | null>(null);
export function useUi() {
  const c = useContext(UiCtx);
  if (!c) throw new Error('useUi outside provider');
  return c;
}
