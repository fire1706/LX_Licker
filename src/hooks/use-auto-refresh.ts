'use client';

import { useEffect, useRef, useState } from 'react';

interface AutoRefreshState<T> {
  data: T | null;
  /** Last fetch failed (data, if any, is from an earlier successful fetch). */
  offline: boolean;
  lastUpdated: number | null;
}

/**
 * Fetch JSON now and then every `intervalMs`, for screens left open for days:
 * - one request at a time (setTimeout chain, never overlapping intervals),
 * - each request times out, failures keep the last good data and retry with
 *   backoff, so the screen recovers by itself after a server restart,
 * - refetches immediately when the tab becomes visible again,
 * - everything is torn down on unmount.
 */
export function useAutoRefresh<T>(url: string | null, intervalMs = 30_000, enabled = true): AutoRefreshState<T> {
  const [state, setState] = useState<AutoRefreshState<T>>({ data: null, offline: false, lastUpdated: null });
  const failures = useRef(0);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    const schedule = (ms: number) => {
      if (cancelled || !enabled) return;
      clearTimeout(timer);
      timer = setTimeout(load, ms);
    };

    async function load() {
      controller?.abort();
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 15_000);
      try {
        const res = await fetch(url!, { cache: 'no-store', signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as T;
        if (cancelled) return;
        failures.current = 0;
        setState({ data: json, offline: false, lastUpdated: Date.now() });
        schedule(intervalMs);
      } catch {
        if (cancelled) return;
        failures.current += 1;
        setState(s => (s.offline ? s : { ...s, offline: true }));
        // 5s, 10s, 20s ... capped at the normal interval
        schedule(Math.min(intervalMs, 5_000 * 2 ** Math.min(failures.current - 1, 4)));
      } finally {
        clearTimeout(timeout);
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') schedule(0);
    };

    load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [url, intervalMs, enabled]);

  return state;
}
