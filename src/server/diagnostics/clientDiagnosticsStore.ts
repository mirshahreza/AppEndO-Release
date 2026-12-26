type FreezeReport = {
  route: string;
  durationMs: number;
  name: string;
  at: string;
};

type ServerErrorReport = {
  status: number;
  path: string;
  message: string;
  at: string;
};

type PageSpeedSample = { lcpMs: number | null; inpMs: number | null; cls: number | null };

/** The 75th percentile of the latest visits of one route; null where no visit had the value. */
type PageSpeedReport = PageSpeedSample & { route: string; visits: number; at: string };

const MAX_ROUTES = 200;
const MAX_VISITS_PER_ROUTE = 100;
const MAX_VISITS_PER_REPORT = 30;

/** By route, the one reported last at the end. */
const pageSpeed = new Map<string, { samples: PageSpeedSample[]; at: string }>();

const freezes: FreezeReport[] = [];
const serverErrors: ServerErrorReport[] = [];

function pushCapped<T>(list: T[], item: T): void {
  list.push(item);
  if (list.length > 50) list.shift();
}

export function recordFreeze(report: FreezeReport): void {
  pushCapped(freezes, report);
}

export function recordServerError(report: ServerErrorReport): void {
  pushCapped(serverErrors, report);
}

/** Ids in a path are left out, so every record page of one kind counts as one route. */
const routePattern = (route: string): string => (
  route.slice(0, 200).replace(/\/(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27})(?=\/|$)/gi, '/:id')
);

const measureOf = (value: unknown, max: number): number | null => (
  typeof value === 'number' && value >= 0 && value <= max ? value : null
);

/** Takes what a browser sent, which may be anything: a visit without a route or a sane value is left out. */
export function recordPageSpeed(visits: unknown): void {
  if (!Array.isArray(visits)) return;
  for (const visit of visits.slice(0, MAX_VISITS_PER_REPORT) as Array<Record<string, unknown> | null>) {
    if (typeof visit?.route !== 'string' || !visit.route.startsWith('/')) continue;
    const sample = { lcpMs: measureOf(visit.lcpMs, 600_000), inpMs: measureOf(visit.inpMs, 600_000), cls: measureOf(visit.cls, 100) };
    if (sample.lcpMs === null && sample.inpMs === null && sample.cls === null) continue;
    const route = routePattern(visit.route);
    const samples = pageSpeed.get(route)?.samples ?? [];
    samples.push(sample);
    if (samples.length > MAX_VISITS_PER_ROUTE) samples.shift();
    pageSpeed.delete(route);
    pageSpeed.set(route, { samples, at: new Date().toISOString() });
    if (pageSpeed.size > MAX_ROUTES) pageSpeed.delete(pageSpeed.keys().next().value!);
  }
}

const percentile75 = (samples: PageSpeedSample[], key: keyof PageSpeedSample): number | null => {
  const values = samples.map((sample) => sample[key]).filter((value) => value !== null).sort((a, b) => a - b);
  return values[Math.ceil(values.length * 0.75) - 1] ?? null;
};

export function readClientDiagnostics(): { freezes: FreezeReport[]; serverErrors: ServerErrorReport[]; pageSpeed: PageSpeedReport[] } {
  return {
    freezes: [...freezes],
    serverErrors: [...serverErrors],
    pageSpeed: [...pageSpeed].map(([route, { samples, at }]) => ({
      route,
      visits: samples.length,
      at,
      lcpMs: percentile75(samples, 'lcpMs'),
      inpMs: percentile75(samples, 'inpMs'),
      cls: percentile75(samples, 'cls'),
    })),
  };
}
