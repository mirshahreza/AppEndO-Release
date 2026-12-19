import fs from 'node:fs';
import path from 'node:path';
// appendo-package:private-vertical:start
import {
  VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS,
  VERTICAL_CANDIDATE_PIPELINE_STAGES,
} from '../../app/platform/clientVerticalServerSafeBridge';
// appendo-package:private-vertical:end
import {
  IS_APPENDO_PLATFORM_REPO,
  isPlatformPackageDeliveredRegistryTarget,
  isPlatformPrivateVerticalPageKey,
  isPlatformPrivateVerticalRoutePattern,
} from '../../config/appEndoPlatformRepo';
import { OPERATOR_PAGE_EDIT_LOCK_POLICY } from '../../config/operatorPageEditLocks';
import type { FeatureGraph } from './aiIndexCodegen';
import type { PageEditLockManifest, PageEditLockManifestEntry } from './operatorPageEditLock';
import { buildManifestEntryFromGraphNode } from './operatorPageEditLock';

// appendo-package:private-vertical:start
const VERTICAL_PRODUCT_SHARED_ROOTS = [
  'src/server/domain/vertical',
  'src/domain/vertical',
  'src/server/routes/vertical.routes.ts',
  'src/server/routes/vertical',
  'scripts/vertical-phase1',
  'scripts/vertical-etl',
  'scripts/vertical-phase3',
];
// appendo-package:private-vertical:end

function modulePathToFeatureRoot(modulePath: string): string | null {
  const match = modulePath.match(/^@\/features\/([^/]+)\//);
  if (!match) return null;
  return `src/features/${match[1]}`;
}

function readRouteBindingPageKeys(rootDir: string): Array<{ pageKey: string; routePattern: string }> {
  const dir = path.join(rootDir, 'workspace/platform-registry/route-bindings');
  if (!fs.existsSync(dir)) return [];

  const entries: Array<{ pageKey: string; routePattern: string }> = [];
  for (const fileName of fs.readdirSync(dir)) {
    if (!fileName.endsWith('.json')) continue;
    const raw = JSON.parse(fs.readFileSync(path.join(dir, fileName), 'utf8')) as {
      pageKey?: string;
      routePattern?: string;
    };
    if (!raw.pageKey || !raw.routePattern) continue;
    entries.push({ pageKey: raw.pageKey, routePattern: raw.routePattern });
  }
  return entries;
}

function mergeEntry(
  map: Map<string, PageEditLockManifestEntry>,
  entry: PageEditLockManifestEntry,
): void {
  const existing = map.get(entry.pageKey);
  if (!existing) {
    map.set(entry.pageKey, entry);
    return;
  }
  const searchRoots = [...new Set([...existing.searchRoots, ...entry.searchRoots])];
  map.set(entry.pageKey, {
    ...existing,
    label: existing.label || entry.label,
    routePattern: existing.routePattern ?? entry.routePattern,
    searchRoots,
  });
}

function buildPageEditLockManifest(rootDir: string, graph: FeatureGraph): PageEditLockManifest {
  const byKey = new Map<string, PageEditLockManifestEntry>();

  for (const node of graph.nodes) {
    if (IS_APPENDO_PLATFORM_REPO && isPlatformPrivateVerticalPageKey(node.pageKey)) {
      continue;
    }
    if (IS_APPENDO_PLATFORM_REPO && isPlatformPackageDeliveredRegistryTarget(node.pageKey)) {
      continue;
    }
    mergeEntry(byKey, buildManifestEntryFromGraphNode(node));
  }

  // appendo-package:private-vertical:start
  if (!IS_APPENDO_PLATFORM_REPO) for (const page of VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS) {
    const roots: string[] = [];
    const featureRoot = modulePathToFeatureRoot(page.modulePath);
    if (featureRoot) roots.push(featureRoot);
    mergeEntry(byKey, {
      pageKey: page.pageKey,
      label: page.title,
      routePattern: null,
      searchRoots: roots,
      source: 'package-ui',
    });
  }

  if (!IS_APPENDO_PLATFORM_REPO) {
  for (const stage of VERTICAL_CANDIDATE_PIPELINE_STAGES) {
    mergeEntry(byKey, {
      pageKey: stage.pageKey,
      label: stage.legacyTitleAr,
      routePattern: stage.segment,
      searchRoots: ['src/features/vertical-geo-responsibility'],
      source: 'package-ui',
    });
  }
  }
  // appendo-package:private-vertical:end

  for (const binding of readRouteBindingPageKeys(rootDir)) {
    if (
      IS_APPENDO_PLATFORM_REPO
      && (isPlatformPrivateVerticalPageKey(binding.pageKey)
        || isPlatformPrivateVerticalRoutePattern(binding.routePattern)
        || isPlatformPackageDeliveredRegistryTarget(binding.pageKey, binding.routePattern))
    ) {
      continue;
    }
    const existing = byKey.get(binding.pageKey);
    let searchRoots: string[] = existing?.searchRoots.length ? existing.searchRoots : [];
    // appendo-package:private-vertical:start
    if (!existing?.searchRoots.length && binding.pageKey.startsWith('vertical-')) {
      searchRoots = [...VERTICAL_PRODUCT_SHARED_ROOTS];
    }
    // appendo-package:private-vertical:end

    mergeEntry(byKey, {
      pageKey: binding.pageKey,
      label: existing?.label ?? binding.pageKey,
      routePattern: binding.routePattern,
      searchRoots,
      source: existing?.source ?? 'route-binding',
    });
  }

  let pages = [...byKey.values()];
  if (IS_APPENDO_PLATFORM_REPO) {
    pages = pages.filter(
      (page) => !isPlatformPrivateVerticalPageKey(page.pageKey)
        && !isPlatformPrivateVerticalRoutePattern(page.routePattern)
        && !isPlatformPackageDeliveredRegistryTarget(page.pageKey, page.routePattern),
    );
  }
  pages.sort((a, b) => a.pageKey.localeCompare(b.pageKey));

  return {
    version: graph.version,
    generatedAt: new Date().toISOString(),
    policy: OPERATOR_PAGE_EDIT_LOCK_POLICY,
    pageCount: pages.length,
    pages,
  };
}

export function writePageEditLockManifest(rootDir: string, graph: FeatureGraph): PageEditLockManifest {
  const manifest = buildPageEditLockManifest(rootDir, graph);
  const outPath = path.join(rootDir, 'docs/ai/page-edit-locks.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

export function loadPageEditLockManifest(rootDir = process.cwd()): PageEditLockManifest {
  const filePath = path.join(rootDir, 'docs/ai/page-edit-locks.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as PageEditLockManifest;
}

// appendo-package:private-vertical:start
/** private-vertical package pages that share server/domain code — used in cursor feature rules. */
function verticalProductPageLockRuleGlobs(pageKey: string, featureRoot: string | null): string[] {
  const globs = featureRoot ? [`${featureRoot}/**`] : [];
  if (pageKey.startsWith('vertical-')) {
    for (const root of VERTICAL_PRODUCT_SHARED_ROOTS) {
      if (root.endsWith('.ts')) {
        globs.push(root);
      } else {
        globs.push(`${root}/**`);
      }
    }
  }
  return [...new Set(globs)];
}

function resolvePackagePageFeatureRoot(pageKey: string): string | null {
  const fromExport = VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS.find((p) => p.pageKey === pageKey);
  if (fromExport) return modulePathToFeatureRoot(fromExport.modulePath);
  if (pageKey.startsWith('vertical-geo-responsibility-candidate-')) {
    return 'src/features/vertical-geo-responsibility';
  }
  if (pageKey.startsWith('vertical-members') || pageKey.startsWith('vertical-nakhebin')) {
    return 'src/features/vertical-members';
  }
  if (pageKey.startsWith('vertical-institutes')) {
    return 'src/features/vertical-institutes';
  }
  return null;
}

function buildVerticalProductCursorPageLockRules(
  rootDir: string,
  graph: FeatureGraph,
): Array<{ pageKey: string; mdc: string }> {
  const manifest = buildPageEditLockManifest(rootDir, graph);
  const verticalPages = manifest.pages.filter((p) => p.pageKey.startsWith('vertical-'));
  const written: Array<{ pageKey: string; mdc: string }> = [];

  for (const page of verticalPages) {
    const featureRoot = resolvePackagePageFeatureRoot(page.pageKey);
    const globs = verticalProductPageLockRuleGlobs(page.pageKey, featureRoot);
    if (globs.length === 0) continue;

    const fileName = `feature-${page.pageKey}.mdc`;
    const lines = [
      '---',
      `description: ${page.label} (private-vertical) — page edit lock`,
      'globs:',
      ...globs.map((g) => `  - ${g}`),
      'alwaysApply: false',
      '---',
      '',
      `# ${page.label} (\`pageKey: ${page.pageKey}\`)`,
      '',
      `- **Edit lock:** locked until the operator prompt explicitly names \`${page.pageKey}\`${page.routePattern ? `, route \`${page.routePattern}\`,` : ','} or this page.`,
      '- **Unlock:** operator names the page in the current prompt — not implied by nearby work.',
      '- **Manifest:** `docs/ai/page-edit-locks.json` · policy `all-locked` in `src/config/operatorPageEditLocks.ts`',
      '',
    ];
    written.push({ pageKey: page.pageKey, mdc: `${lines.join('\n')}` });
  }

  return written;
}

export function writeVerticalProductCursorPageLockRules(rootDir: string, graph: FeatureGraph): string[] {
  if (IS_APPENDO_PLATFORM_REPO) {
    return [];
  }
  const rulesDir = path.join(rootDir, '.cursor/rules');
  fs.mkdirSync(rulesDir, { recursive: true });
  const rules = buildVerticalProductCursorPageLockRules(rootDir, graph);
  const written: string[] = [];
  for (const rule of rules) {
    const fileName = `feature-${rule.pageKey}.mdc`;
    fs.writeFileSync(path.join(rulesDir, fileName), rule.mdc, 'utf8');
    written.push(fileName);
  }
  return written.sort((a, b) => a.localeCompare(b));
}
// appendo-package:private-vertical:end
