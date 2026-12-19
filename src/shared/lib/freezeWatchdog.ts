/** Reports main-thread stalls longer than 2s. The server stores the latest reports in memory. */
export function installFreezeWatchdog(): void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return;
  let observer: PerformanceObserver;
  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration < 2_000) continue;
        const body = JSON.stringify({
          route: window.location.pathname,
          durationMs: Math.round(entry.duration),
          name: entry.name,
        });
        void fetch('/api/client-diagnostics', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          credentials: 'include',
        }).catch(() => undefined);
      }
    });
    observer.observe({ entryTypes: ['longtask'] });
  } catch {
    // longtask is not available in every browser.
  }
}
