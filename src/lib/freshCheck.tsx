import { useCallback, useEffect, useRef } from 'react';
import { useStore } from './store';
import { useScored } from './hooks';
import { etb, uid } from './format';
import type { Scored } from './scoring';
import type { AlertRule, AppNotification } from '../types';

const FIVE_HOURS = 5 * 3600_000;

export function matches(rule: AlertRule, s: Scored) {
  const l = s.listing;
  if (rule.freshOnly && !s.fresh) return false;
  if (rule.maxPriceEtb && l.priceEtb > rule.maxPriceEtb) return false;
  if (rule.minRamGb && l.ramGb < rule.minRamGb) return false;
  if (rule.brand && l.brand.toLowerCase() !== rule.brand.toLowerCase()) return false;
  if (rule.subCity && l.subCity !== rule.subCity) return false;
  if (rule.minScore && s.score < rule.minScore) return false;
  return true;
}

/** Runs the fresh check every 5 hours while the app is open. There is no server, so nothing runs when the tab is closed. */
export function useFreshCheck(schedule = true) {
  const { state, addNotifications, updateSettings } = useStore();
  const { scoped } = useScored();
  const ref = useRef({ state, scoped });
  ref.current = { state, scoped };

  const run = useCallback((manual = false): number => {
    const { state: st, scoped: sc } = ref.current;
    const existing = new Set(st.notifications.map((n) => `${n.ruleId}|${n.listingId}`));
    const out: AppNotification[] = [];
    for (const rule of st.alertRules.filter((r) => r.enabled)) {
      for (const s of sc) {
        if (!matches(rule, s) || existing.has(`${rule.id}|${s.listing.id}`)) continue;
        out.push({
          id: uid('n'), ruleId: rule.id, listingId: s.listing.id, read: false, createdAt: new Date().toISOString(),
          message: `${rule.name}: ${s.listing.title} at ${etb(s.listing.priceEtb)} (${s.listing.sourceType})`,
        });
      }
    }
    if (out.length) addNotifications(out);
    updateSettings({ lastFreshCheck: new Date().toISOString() });
    if (manual && 'Notification' in window && Notification.permission === 'granted' && out.length) {
      try { new Notification('Laptop Deal Finder', { body: `${out.length} new match(es)` }); } catch { /* not allowed here */ }
    }
    return out.length;
  }, [addNotifications, updateSettings]);

  useEffect(() => {
    if (!schedule) return;
    const last = ref.current.state.settings.lastFreshCheck;
    const due = !last || Date.now() - new Date(last).getTime() >= FIVE_HOURS;
    if (due) run();
    const t = setInterval(() => run(), FIVE_HOURS);
    return () => clearInterval(t);
  }, [run, schedule]);

  return run;
}

