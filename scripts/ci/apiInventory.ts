/**
 * API endpoint inventory (issue #290): every Express route under src/server/routes with its
 * method, path, the auth check the route itself does, and its exposure (public rule or internal)
 * from src/server/config/apiExposure.ts plus the verticals' rule lists.
 *
 *   npx tsx scripts/ci/apiInventory.ts           # print
 *   npx tsx scripts/ci/apiInventory.ts --write   # update docs/standards/api-inventory.md
 *
 * A static scan: it reads route registrations (`router.get('/x', …)`, `app.use('/api/y', …, router)`,
 * `registerXRoutes(router)`), not a running server. Package API manifests, server functions and
 * Data API (edge API) routes are dynamic and listed by rule only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CORE_PUBLIC_API_RULES,
  CORE_RATE_LIMITED_INTERNAL_API_RULES,
  findApiRule,
  findPublicApiRule,
  type PublicApiRule,
  type RateLimitedInternalApiRule,
} from '../../src/server/config/apiExposure';
/** Platform repo: private-vertical/optional-product route rules ship in product packages, not in this tree. */
const VERTICAL_PUBLIC_API_RULES: readonly PublicApiRule[] = [];
const VERTICAL_RATE_LIMITED_INTERNAL_API_RULES: readonly RateLimitedInternalApiRule[] = [];
const OPTIONAL_PRODUCT_PUBLIC_API_RULES: readonly PublicApiRule[] = [];

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROUTES_DIR = path.join(REPO_ROOT, 'src', 'server', 'routes');
/** Epic #709 2b+ — vertical HTTP slices under server/domain (vertical, optional-product) routes dirs; lazy-mounted from vertical.routes. */
const VERTICAL_ROUTE_DIRS: string[] = [];
export const INVENTORY_DOC = path.join(REPO_ROOT, 'docs', 'standards', 'api-inventory.md');

const PUBLIC_RULES: readonly PublicApiRule[] = [
  ...CORE_PUBLIC_API_RULES,
  ...VERTICAL_PUBLIC_API_RULES,
  ...OPTIONAL_PRODUCT_PUBLIC_API_RULES,
];
const INTERNAL_LIMIT_RULES: readonly RateLimitedInternalApiRule[] = [...CORE_RATE_LIMITED_INTERNAL_API_RULES, ...VERTICAL_RATE_LIMITED_INTERNAL_API_RULES];

const SESSION_MARKERS = /\b(requireAuth|adminOnly|adminGuard|requireRole|requireAdminOrDeveloper|requireAdmin\w*|createBuiltInRouteGuard|requireOptionalProductAuthOrApiKey|require\w+Access)\b/;
/** Guards that ask for a role; a file's own `const adminOnly = requireRole(…)` counts by its name. */
const ROLE_GUARD = String.raw`requireRole\(|requireAdminOrDeveloper\b|requireBuilderStudioAccess\b|createBuiltInRouteGuard\((?!\s*'authenticated')`;
const ROLE_ALIAS = new RegExp(String.raw`\bconst\s+(\w+)\s*=\s*(?:${ROLE_GUARD})`, 'g');
const SESSION_ALIAS = /\bconst\s+(\w+)\s*=\s*requireAuth\b/g;
const OPTIONAL_MARKERS = /\b(optionalAuth|attachAuthIfPresent|tryAttachAuth)\b/;

export type InventoryRoute = {
  method: string;
  path: string;
  /** What the route itself checks: `role`, `session`, `optional`, or `none` (the guard decides). */
  routeCheck: 'role' | 'session' | 'optional' | 'none';
  exposure: 'public' | 'internal';
  rule: string;
  group: string;
  file: string;
};

const listRouteFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === '__tests__' ? [] : listRouteFiles(full);
  return entry.name.endsWith('.ts') ? [full] : [];
});

/** Text of a call's arguments: from `openIndex` (the `(`) to its matching `)`. */
const callArgs = (source: string, openIndex: number): string => {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, i);
    }
  }
  return source.slice(openIndex + 1);
};

/** Middleware part of a route's arguments (before the inline handler body, if any). */
const middlewareText = (args: string): string => {
  const cut = args.search(/async\s*\(|\(\s*_?req\b|\(\s*\)\s*=>|=>/);
  return cut >= 0 ? args.slice(0, cut) : args;
};

type GuardMarkers = { role: RegExp; session: RegExp };

/** Guard names of one file: the shared ones and the file's own constants for them. */
const guardMarkersOf = (source: string): GuardMarkers => {
  const withAliases = (base: string, alias: RegExp) => new RegExp([
    base,
    ...[...source.matchAll(alias)].map((match) => String.raw`\b${match[1]}\b`),
  ].join('|'));
  return { role: withAliases(ROLE_GUARD, ROLE_ALIAS), session: withAliases(SESSION_MARKERS.source, SESSION_ALIAS) };
};

const checkOf = (text: string, markers: GuardMarkers): InventoryRoute['routeCheck'] => {
  if (markers.role.test(text)) return 'role';
  if (markers.session.test(text)) return 'session';
  if (OPTIONAL_MARKERS.test(text)) return 'optional';
  return 'none';
};

const strictestCheck = (...checks: InventoryRoute['routeCheck'][]): InventoryRoute['routeCheck'] => (
  (['role', 'session', 'optional'] as const).find((check) => checks.includes(check)) ?? 'none'
);

const joinPath = (prefix: string, sub: string): string => {
  const joined = `${prefix.replace(/\/+$/, '')}/${sub.replace(/^\/+/, '')}`.replace(/\/+$/, '');
  return joined || '/';
};

type Mount = { prefix: string; check: InventoryRoute['routeCheck'] };

type FileScan = {
  file: string;
  source: string;
  markers: GuardMarkers;
  routerVars: Set<string>;
  mounts: Map<string, Mount[]>;
  /** register function name → its router parameter name. */
  registerFns: Map<string, string>;
  /** register function name → router variable it is called with in this file. */
  registerCalls: Array<{ fn: string; routerVar: string }>;
};

const scanFile = (file: string): FileScan => {
  const source = fs.readFileSync(file, 'utf8');
  const markers = guardMarkersOf(source);
  const routerVars = new Set<string>();
  for (const m of source.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*(?:express\.)?Router\s*\(/g)) routerVars.add(m[1]);
  const mounts = new Map<string, Mount[]>();
  for (const m of source.matchAll(/\.use\(\s*(['"`])(\/api[^'"`]*)\1/g)) {
    const args = callArgs(source, (m.index ?? 0) + m[0].indexOf('('));
    const parts = args.split(',').map((part) => part.trim()).filter(Boolean);
    const last = parts[parts.length - 1]?.replace(/\)+$/, '');
    if (!last || !routerVars.has(last)) continue;
    const list = mounts.get(last) ?? [];
    list.push({ prefix: m[2], check: checkOf(parts.slice(1, -1).join(','), markers) });
    mounts.set(last, list);
  }
  const registerFns = new Map<string, string>();
  for (const m of source.matchAll(/export\s+(?:const|function)\s+(register\w+)\s*=?\s*\(\s*(\w+)\s*:\s*Router/g)) registerFns.set(m[1], m[2]);
  const registerCalls: FileScan['registerCalls'] = [];
  for (const m of source.matchAll(/\b(register\w+Routes)\(\s*(\w+)\s*\)/g)) registerCalls.push({ fn: m[1], routerVar: m[2] });
  return { file, source, markers, routerVars, mounts, registerFns, registerCalls };
};

const classify = (method: string, apiPath: string): Pick<InventoryRoute, 'exposure' | 'rule' | 'group'> => {
  const relative = apiPath.slice(4) || '/';
  const methods = method === 'ALL' ? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] : [method];
  for (const m of methods) {
    const rule = findPublicApiRule(PUBLIC_RULES, m, relative);
    if (rule) return { exposure: 'public', rule: rule.id, group: rule.group };
  }
  for (const m of methods) {
    const rule = findApiRule(INTERNAL_LIMIT_RULES, m, relative);
    if (rule) return { exposure: 'internal', rule: rule.id, group: rule.group };
  }
  return { exposure: 'internal', rule: '', group: '' };
};

/** Epic #709 A2 (#728 / #735): lazy vertical slices call `register(router)` — static scan still needs mount prefixes. */
const applyLazyRouteSliceRegisterMounts = (scans: FileScan[], registerMounts: Map<string, Mount[]>): void => {
  for (const scan of scans) {
    if (!/\b\w+_ROUTE_SLICES\b/.test(scan.source)) continue;

    const appMount = scan.source.match(/app\.use\(\s*(['"`])(\/api\/[^'"`]+)\1\s*,\s*(\w+)\s*\)/);
    if (!appMount) continue;

    const prefix = appMount[2];
    const routerVar = appMount[3];
    const routerMiddleware = [...scan.source.matchAll(new RegExp(`\\b${routerVar}\\.use\\(([^)]+)\\)`, 'g'))]
      .map((match) => match[1] ?? '')
      .join(',');
    const mountCheck = checkOf(routerMiddleware, scan.markers);

    for (const match of scan.source.matchAll(/registerExport:\s*'([^']+)'/g)) {
      registerMounts.set(match[1], [{ prefix, check: mountCheck }]);
    }
  }
};

/** `app.post(SOME_PATH, …)`: the path is a constant of the server code. */
const serverPathConstants = (): Map<string, string> => {
  const constants = new Map<string, string>();
  const visit = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.name.endsWith('.ts')) {
        for (const m of fs.readFileSync(full, 'utf8').matchAll(/export const ([A-Z][A-Z0-9_]*) = '(\/api\/[^']*)'/g)) constants.set(m[1], m[2]);
      }
    }
  };
  visit(path.join(REPO_ROOT, 'src', 'server'));
  return constants;
};

const listExistingRouteFiles = (): string[] => {
  const files = listRouteFiles(ROUTES_DIR);
  for (const dir of VERTICAL_ROUTE_DIRS) {
    if (fs.existsSync(dir)) files.push(...listRouteFiles(dir));
  }
  return files;
};

export function collectApiRoutes(): InventoryRoute[] {
  const scans = [...new Set(listExistingRouteFiles())].sort().map(scanFile);
  // register function → mounts it inherits from the router it is called with.
  const registerMounts = new Map<string, Mount[]>();
  for (const scan of scans) {
    for (const call of scan.registerCalls) {
      const mounts = scan.mounts.get(call.routerVar);
      if (mounts) registerMounts.set(call.fn, [...(registerMounts.get(call.fn) ?? []), ...mounts]);
    }
  }
  applyLazyRouteSliceRegisterMounts(scans, registerMounts);

  const routes: InventoryRoute[] = [];
  const seen = new Set<string>();
  let pathConstants: Map<string, string> | undefined;
  const add = (method: string, apiPath: string, check: InventoryRoute['routeCheck'], file: string) => {
    const key = `${method} ${apiPath}`;
    if (seen.has(key)) return;
    seen.add(key);
    routes.push({ method, path: apiPath, routeCheck: check, ...classify(method, apiPath), file: path.relative(REPO_ROOT, file).replace(/\\/g, '/') });
  };

  for (const scan of scans) {
    const paramMounts = new Map<string, Mount[]>();
    for (const [fn, param] of scan.registerFns) {
      const mounts = registerMounts.get(fn);
      if (mounts) paramMounts.set(param, mounts);
    }
    for (const m of scan.source.matchAll(/\bapp\.(get|post|put|patch|delete|all)\(\s*([A-Z][A-Z0-9_]*)\s*,/g)) {
      pathConstants ??= serverPathConstants();
      const apiPath = pathConstants.get(m[2]);
      if (!apiPath) throw new Error(`${scan.file}: the path constant ${m[2]} was not found.`);
      add(m[1].toUpperCase(), apiPath, checkOf(middlewareText(callArgs(scan.source, (m.index ?? 0) + m[0].indexOf('('))), scan.markers), scan.file);
    }
    // `router.route('/x').get(a).put(b)` names the path once, before its verbs.
    for (const m of scan.source.matchAll(/\b(\w+)\.route\(\s*'([^']*)'\s*\)((?:\s*\.(?:get|post|put|patch|delete|all)\([^()]*\))+)/g)) {
      const [, target, subPath, chain] = m;
      for (const [, verb, args] of chain.matchAll(/\.(\w+)\(([^()]*)\)/g)) {
        for (const mount of scan.mounts.get(target) ?? paramMounts.get(target) ?? []) {
          add(verb.toUpperCase(), joinPath(mount.prefix, subPath), strictestCheck(mount.check, checkOf(args, scan.markers)), scan.file);
        }
      }
    }
    for (const m of scan.source.matchAll(/\b(\w+)\.(get|post|put|patch|delete|all)\(\s*(['"`])([^'"`]*)\3/g)) {
      const [, target, verb, , subPath] = m;
      if (subPath.includes('${')) continue;
      const args = callArgs(scan.source, (m.index ?? 0) + m[0].indexOf('('));
      const ownCheck = checkOf(middlewareText(args.slice(args.indexOf(subPath) + subPath.length)), scan.markers);
      const method = verb.toUpperCase();
      const mounts = scan.mounts.get(target) ?? paramMounts.get(target);
      if (mounts) {
        for (const mount of mounts) {
          add(method, joinPath(mount.prefix, subPath), strictestCheck(mount.check, ownCheck), scan.file);
        }
      } else if (subPath.toLowerCase().startsWith('/api')) {
        add(method, subPath, ownCheck, scan.file);
      }
    }
  }
  return routes.sort((a, b) => (a.path === b.path ? a.method.localeCompare(b.method) : a.path.localeCompare(b.path)));
}

const cell = (value: string): string => value.replace(/\|/g, '\\|');

export function renderInventory(): string {
  const routes = collectApiRoutes();
  const publicCount = routes.filter((route) => route.exposure === 'public').length;
  const lines = [
    '# API inventory (generated)',
    '',
    '<!-- Generated by scripts/ci/apiInventory.ts. Do not edit by hand: run `npx tsx scripts/ci/apiInventory.ts --write`. -->',
    '',
    'Every Express route found under `src/server/routes` (issue #290). Rules: [`api-exposure.md`](api-exposure.md).',
    '',
    '- **Exposure** comes from `src/server/config/apiExposure.ts` and the verticals\' rule lists. Anything',
    '  without a public rule is `internal`: the API exposure guard answers 401 without a session.',
    '- **Route check** is what the route itself also checks: `role` (a role guard), `session`',
    '  (requireAuth, an API-key check), `optional` (reads a session if present) or `none`. An internal',
    '  route without `role` has its reason in `scripts/ci/__tests__/routeAuthorization.guard.test.ts`.',
    '- **Group** is the rate-limit group (public routes, and internal routes with a per-user limit).',
    '- Not listed (dynamic, labeled where they live): package API manifest entries (`auth: "public"`),',
    '  server functions and Data API (edge API) routes whose access control is public. They are',
    '  public only through those labels; their rate-limit group is inferred from the path.',
    '',
    `Totals: ${routes.length} routes, ${publicCount} public, ${routes.length - publicCount} internal.`,
    '',
    '| Method | Path | Route check | Exposure | Rule | Group | File |',
    '|---|---|---|---|---|---|---|',
    ...routes.map((route) => `| ${route.method} | \`${cell(route.path)}\` | ${route.routeCheck} | ${route.exposure} | ${route.rule} | ${route.group} | ${route.file.replace('src/server/routes/', '')} |`),
    '',
  ];
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const text = renderInventory();
  if (process.argv.includes('--write')) {
    fs.writeFileSync(INVENTORY_DOC, text);
    console.log(`Wrote ${path.relative(REPO_ROOT, INVENTORY_DOC)}.`);
  } else {
    process.stdout.write(text);
  }
}
