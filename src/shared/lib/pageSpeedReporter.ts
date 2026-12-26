/** One visit of a route. LCP is only known for the page the browser loaded, not for later in-app navigations. */
export type PageSpeedVisit = { route: string; lcpMs?: number; inpMs?: number; cls?: number };

const MAX_VISITS_PER_REPORT = 30;

type LayoutShiftEntry = PerformanceEntry & { value: number; hadRecentInput: boolean };
type InteractionEntry = PerformanceEntry & { interactionId?: number };
type NavigationHost = { navigation?: EventTarget };

/** Collects the visits: which route an entry belongs to is decided by when the entry started, as a click that navigates is reported late. */
export const createPageSpeedCollector = (firstRoute: string) => {
  type Visit = PageSpeedVisit & { from: number; shiftSum: number; shiftFirstAt: number; shiftLastAt: number };
  const newVisit = (route: string, from: number): Visit => ({ route, from, shiftSum: 0, shiftFirstAt: 0, shiftLastAt: 0 });
  let visits: Visit[] = [newVisit(firstRoute, 0)];
  let landing: Visit | null = visits[0]!;
  const visitAt = (time: number): Visit => visits.findLast((visit) => visit.from <= time) ?? visits[0]!;

  return {
    navigated(route: string, at: number): void {
      if (visits.at(-1)!.route !== route) visits.push(newVisit(route, at));
    },
    painted(at: number): void {
      if (landing) landing.lcpMs = Math.round(at);
    },
    interacted(startedAt: number, durationMs: number): void {
      const visit = visitAt(startedAt);
      visit.inpMs = Math.max(visit.inpMs ?? 0, Math.round(durationMs));
    },
    /** CLS is the worst burst of shifts: at most 1 s between two shifts, at most 5 s in all. */
    shifted(at: number, value: number): void {
      const visit = visitAt(at);
      const sameBurst = visit.shiftSum > 0 && at - visit.shiftLastAt < 1_000 && at - visit.shiftFirstAt < 5_000;
      visit.shiftSum = sameBurst ? visit.shiftSum + value : value;
      if (!sameBurst) visit.shiftFirstAt = at;
      visit.shiftLastAt = at;
      visit.cls = Math.max(visit.cls ?? 0, Math.round(visit.shiftSum * 1_000) / 1_000);
    },
    /** The visits with a measurement since the last call. The current route goes on as a new visit. */
    take(now: number): PageSpeedVisit[] {
      const done = visits;
      visits = [newVisit(done.at(-1)!.route, now)];
      landing = null;
      return done
        .filter((visit) => visit.lcpMs !== undefined || visit.inpMs !== undefined || visit.cls !== undefined)
        .slice(-MAX_VISITS_PER_REPORT)
        .map(({ route, lcpMs, inpMs, cls }) => ({ route, lcpMs, inpMs, cls }));
    },
  };
};

/** Sends LCP, INP and CLS of each visited route once the tab is hidden. The server keeps the latest in memory. */
export function installPageSpeedReporter(): void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return;
  const collector = createPageSpeedCollector(window.location.pathname);
  const observe = (options: PerformanceObserverInit & { durationThreshold?: number }, onEntry: (entry: PerformanceEntry) => void): void => {
    // A browser without this entry type reports the other ones.
    if (!PerformanceObserver.supportedEntryTypes?.includes(options.type ?? '')) return;
    new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ ...options, buffered: true });
  };
  observe({ type: 'largest-contentful-paint' }, (entry) => collector.painted(entry.startTime));
  observe({ type: 'event', durationThreshold: 40 }, (entry) => {
    if ((entry as InteractionEntry).interactionId) collector.interacted(entry.startTime, entry.duration);
  });
  observe({ type: 'layout-shift' }, (entry) => {
    const shift = entry as LayoutShiftEntry;
    if (!shift.hadRecentInput) collector.shifted(shift.startTime, shift.value);
  });
  (window as unknown as NavigationHost).navigation?.addEventListener('currententrychange', () => {
    collector.navigated(window.location.pathname, performance.now());
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    const visits = collector.take(performance.now());
    if (visits.length === 0) return;
    void fetch('/api/client-diagnostics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ visits }),
      credentials: 'include',
      keepalive: true,
    }).catch(() => undefined);
  });
}
