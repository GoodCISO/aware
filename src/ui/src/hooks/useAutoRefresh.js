import { useCallback, useEffect, useRef, useState } from 'react';

// Dashboard auto-update: every data container refreshes itself on an
// interval instead of showing mount-time data until a manual reload.
//
// Behaviour:
//   * loads immediately on mount, then every `intervalMs` (default 30s)
//   * pauses while the tab is hidden (no background polling load)
//   * refreshes immediately when the tab becomes visible / regains focus
//   * never overlaps: a slow load skips ticks until it settles
//   * broadcasts `aware:auto-refresh` so the header can show
//     "auto-updates every 30s · updated HH:MM:SS"
export const AUTO_REFRESH_MS = 30_000;

export function useAutoRefresh(load, intervalMs = AUTO_REFRESH_MS) {
  const [lastUpdated, setLastUpdated] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      await loadRef.current();
      const now = new Date();
      setLastUpdated(now);
      window.dispatchEvent(new window.CustomEvent('aware:auto-refresh', {
        detail: { at: now.toISOString(), intervalMs },
      }));
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }, [intervalMs]);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [refresh, intervalMs]);

  return { lastUpdated, refreshing, refresh };
}

export default useAutoRefresh;
