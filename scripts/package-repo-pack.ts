#!/usr/bin/env tsx
/**
 * Packs a package repository (AppEndO-Pkg-*) into an installable ZIP.
 *
 * Usage: npm run package:pack -- <package-repo-dir>
 *
 * Reads `appendo.package.json` in the repo:
 *   id, name, version, requiredAppVersion, description,
 *   serverModules: [{ id, source, bundleNpm? }] — TypeScript entry exporting mount(router, context);
 *                  bundleNpm lists npm packages to ship inside the module (the platform does not have
 *                  them), installed in the package repo. Their optional native parts are left out.
 *   uiPages:       [{ pageKey, entry, route }] — must pass the UI check (package-ui-check.ts: the P0
 *                  rules of the UI touchstone, ui-design-system §11) or the ZIP is refused
 *   dbObjects:     [CapabilityDbObject] — script paths relative to the repo
 *   apiCatalog:    path of the chat operation catalog (appendo-package-api-catalog JSON); every operation
 *                  must meet the chat description bar with the titles and examples in cultureKeys
 *   agents, agentSkills, agentEvents: paths of the package's agents, skills and user events
 *   agentSkillScores: path of the skills' test scores, written by eval:endo --kind skills --mode live --save
 *                  (docs/standards/ai-mcp.md §Agents and skills); titles and examples come from cultureKeys too
 *   cultureKeys:   [{ source, bundleId? }] — JSON of translation keys, one per bundle (us, ir, iq)
 *   navigationPatches: [{ navigationId, source }] — JSON of the menu group the package adds (package-ui.md
 *                  §Studio nav group); only this package's own pages
 *   sessionContext: [{ key, scope, visibility, label, description? }] — session-context keys a server
 *                  module supplies (copied to capabilities.session_context as written)
 *   staticAssets:  [{ assetKey, path, mime?, public? }] — copied into the ZIP and listed on
 *                  capabilities.static_assets (#163). Public assets are served without a session.
 *
 * Server modules are bundled to CommonJS; `appendo-host:` imports stay as requires that the
 * platform resolves (packageServerModuleHost.ts), npm packages stay external.
 * UI pages are bundled to one ESM file each; `appendo-ui-host:@/x` becomes `@/x`, which the
 * platform's package UI compiler resolves.
 */
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import * as esbuild from 'esbuild';
import { computePackageArtifactHashFromZip } from '../src/core/packages/packageArtifactHash';
import { checkPackageAssistantContent } from '../src/core/packages/packageAgentContent';
import {
  validateManifest,
  type CapabilityDbObject,
  type PackageManifest,
} from '../src/core/packages/PackageManifestValidator';
import { createPackageUiCssInjectPlugin } from '../src/server/services/package-runtime/packageUiCssInject';
import { fieldsPackagePackLeavesOut } from './package-pack-fields';
import { checkPackageUiPages, formatPackageUiFindings } from './package-ui-check';

type RepoManifest = {
  id: string;
  name: string;
  version: string;
  requiredAppVersion: string;
  description?: string;
  serverModules?: Array<{ id: string; source: string; bundleNpm?: string[] }>;
  uiPages?: Array<{
    pageKey: string;
    entry: string;
    route?: string;
    surface?: 'studio' | 'personal' | 'public';
    suggestedRoutePattern?: string;
    /** Roles that may open a studio page next to ADMIN. */
    allowRoles?: string[];
    /** Inline npm deps (except React / router / query, which stay host globals). Needed for Word. */
    bundleNpm?: boolean;
  }>;
  dbObjects?: CapabilityDbObject[];
  apiCatalog?: string;
  agents?: string;
  agentSkills?: string;
  agentSkillScores?: string;
  agentEvents?: string;
  cultureKeys?: Array<{ source: string; bundleId?: string }>;
  navigationPatches?: Array<{ navigationId: string; source: string }>;
  sessionContext?: NonNullable<PackageManifest['capabilities']['session_context']>;
  publicUiModules?: string[];
  personalShortcuts?: NonNullable<PackageManifest['capabilities']['personal_shortcuts']>;
  staticAssets?: NonNullable<PackageManifest['capabilities']['static_assets']>;
};

function readRepoJson(repoDir: string, relativePath: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(repoDir, relativePath), 'utf8')) as unknown;
}

const UI_HOST_PREFIX = 'appendo-ui-host:';

const uiHostAliasPlugin: esbuild.Plugin = {
  name: 'appendo-ui-host-alias',
  setup(build) {
    build.onResolve({ filter: /^appendo-ui-host:/ }, (args) => ({
      path: args.path.slice(UI_HOST_PREFIX.length),
      external: true,
    }));
  },
};

const serverHostExternalPlugin: esbuild.Plugin = {
  name: 'appendo-host-external',
  setup(build) {
    build.onResolve({ filter: /^appendo-host:/ }, (args) => ({ path: args.path, external: true }));
    build.onResolve({ filter: /^appendo-ui-host:/ }, (args) => ({
      errors: [{ text: `Server code may not import UI host module "${args.path}".` }],
    }));
  },
};

/**
 * Server npm imports stay external (the platform's install supplies them) except the ones the package
 * lists, which are bundled with everything they import. Native add-ons cannot travel in a bundle: a
 * library that treats them as optional gets a normal "module not found" and uses its JS path.
 */
const serverNpmPlugin = (bundled: readonly string[]): esbuild.Plugin => ({
  name: 'appendo-server-npm',
  setup(build) {
    build.onResolve({ filter: /\.node$/ }, () => ({ path: 'native-addon', namespace: 'appendo-native-addon' }));
    build.onLoad({ filter: /.*/, namespace: 'appendo-native-addon' }, () => ({
      contents: "const error = new Error('Native add-ons are not available in a package.'); error.code = 'MODULE_NOT_FOUND'; throw error;",
      loader: 'js',
    }));
    build.onResolve({ filter: /^[^./]/ }, (args) => {
      if (/^[A-Za-z]:/.test(args.path) || args.kind === 'entry-point' || args.path.startsWith('appendo-')) return undefined;
      if (/[\\/]node_modules[\\/]/.test(args.importer)) return undefined;
      const name = args.path.split('/').slice(0, args.path.startsWith('@') ? 2 : 1).join('/');
      return bundled.includes(name) ? undefined : { path: args.path, external: true };
    });
  },
});

const uiOptionalPeerStubPlugin: esbuild.Plugin = {
  name: 'appendo-package-ui-optional-peers',
  setup(build) {
    build.onResolve({ filter: /^(pdf-lib|yjs)$/ }, (args) => ({
      path: args.path,
      namespace: 'appendo-optional-peer',
    }));
    build.onLoad({ filter: /.*/, namespace: 'appendo-optional-peer' }, () => ({
      contents: 'export default {};',
      loader: 'js',
    }));
  },
};

const UI_HOST_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
  'react-router-dom',
  '@tanstack/react-query',
  'lucide-react',
];

const UI_BINARY_EMPTY_LOADERS: esbuild.BuildOptions['loader'] = {
  '.woff': 'empty',
  '.woff2': 'empty',
  '.ttf': 'empty',
  '.eot': 'empty',
  '.otf': 'empty',
  '.wasm': 'empty',
};

async function bundle(options: esbuild.BuildOptions): Promise<string> {
  const result = await esbuild.build({ ...options, write: false, bundle: true, logLevel: 'silent' });
  const output = result.outputFiles?.[0];
  if (!output) throw new Error(`esbuild produced no output for ${String(options.entryPoints)}.`);
  return output.text;
}

async function main(): Promise<void> {
  const repoArg = process.argv[2];
  if (!repoArg) {
    console.error('Usage: npm run package:pack -- <package-repo-dir>');
    process.exit(1);
  }
  const repoDir = path.resolve(repoArg);
  const repo = JSON.parse(fs.readFileSync(path.join(repoDir, 'appendo.package.json'), 'utf8')) as RepoManifest;
  const leftOut = fieldsPackagePackLeavesOut(repo);
  if (leftOut.length > 0) {
    console.error(`package:pack does not ship ${leftOut.map((field) => `"${field}"`).join(', ')} from appendo.package.json. Remove it, or pack with "npx appendo-platform pack --package ." in the package repository.`);
    process.exit(1);
  }
  // The UI touchstone's P0 rules (#116 step 5b) refuse the pack before anything is built.
  const uiCheck = await checkPackageUiPages(repoDir, repo.uiPages ?? []);
  if (!uiCheck.ok) {
    console.error(formatPackageUiFindings(repo.id, uiCheck));
    process.exit(1);
  }
  const zip = new AdmZip();

  const serverModules: NonNullable<PackageManifest['capabilities']['server_modules']> = [];
  for (const serverModule of repo.serverModules ?? []) {
    const code = await bundle({
      entryPoints: [path.join(repoDir, serverModule.source)],
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      plugins: [serverHostExternalPlugin, serverNpmPlugin(serverModule.bundleNpm ?? [])],
    });
    const entry = `server/${serverModule.id}.cjs`;
    zip.addFile(entry, Buffer.from(code, 'utf8'));
    serverModules.push({ id: serverModule.id, entry });
  }

  const uiRoutes: NonNullable<PackageManifest['capabilities']['ui_routes']> = [];
  for (const page of repo.uiPages ?? []) {
    const code = await bundle({
      entryPoints: [path.join(repoDir, page.entry)],
      absWorkingDir: repoDir,
      platform: 'browser',
      format: 'esm',
      target: 'es2020',
      jsx: 'automatic',
      ...(page.bundleNpm
        ? {
          target: 'es2022',
          external: UI_HOST_EXTERNALS,
          loader: UI_BINARY_EMPTY_LOADERS,
          plugins: [uiHostAliasPlugin, createPackageUiCssInjectPlugin(), uiOptionalPeerStubPlugin],
        }
        : {
          packages: 'external' as const,
          plugins: [uiHostAliasPlugin],
        }),
    });
    const entry = `ui/${page.pageKey}.js`;
    zip.addFile(entry, Buffer.from(code, 'utf8'));
    const surface = page.surface ?? 'studio';
    const suggestedRoutePattern = page.suggestedRoutePattern
      ?? (surface === 'personal' || surface === 'public'
        ? (page.route ?? page.pageKey)
        : `packages/${repo.id}/${page.route ?? page.pageKey}`);
    uiRoutes.push({
      pageKey: page.pageKey,
      entry,
      suggestedRoutePattern,
      ...(surface !== 'studio' ? { surface } : {}),
      ...(page.allowRoles !== undefined ? { allowRoles: page.allowRoles } : {}),
    });
  }

  const dbObjects: CapabilityDbObject[] = [];
  for (const dbObject of repo.dbObjects ?? []) {
    for (const script of [dbObject.installScript, dbObject.uninstallScript, dbObject.seedScript]) {
      if (script && !zip.getEntry(script)) {
        zip.addFile(script, fs.readFileSync(path.join(repoDir, script)));
      }
    }
    dbObjects.push(dbObject);
  }

  const apiCatalog: NonNullable<PackageManifest['capabilities']['api_catalog']> = [];
  if (repo.apiCatalog) {
    const document = readRepoJson(repoDir, repo.apiCatalog);
    const entry = 'api-catalog/operations.json';
    zip.addFile(entry, Buffer.from(`${JSON.stringify(document, null, 2)}\n`, 'utf8'));
    apiCatalog.push({ entry });
  }

  // #242 — the package's agents and skills, checked below like its operations.
  const packDocument = (source: string | undefined, entry: string): Array<{ entry: string }> => {
    if (!source) return [];
    zip.addFile(entry, Buffer.from(`${JSON.stringify(readRepoJson(repoDir, source), null, 2)}\n`, 'utf8'));
    return [{ entry }];
  };
  const agents = packDocument(repo.agents, 'agents/agents.json');
  const agentSkills = packDocument(repo.agentSkills, 'agents/skills.json');
  const agentSkillScores = packDocument(repo.agentSkillScores, 'agents/skill-scores.json');
  const agentEvents = packDocument(repo.agentEvents, 'agents/events.json');

  const staticAssets: NonNullable<PackageManifest['capabilities']['static_assets']> = [];
  for (const asset of repo.staticAssets ?? []) {
    const absPath = path.join(repoDir, asset.path);
    if (!fs.existsSync(absPath)) {
      throw new Error(`staticAssets path is missing: ${asset.path}`);
    }
    zip.addFile(asset.path.replace(/\\/g, '/'), fs.readFileSync(absPath));
    staticAssets.push(asset);
  }

  const cultureKeys: NonNullable<PackageManifest['capabilities']['culture_keys']> = [];
  for (const keys of repo.cultureKeys ?? []) {
    const document = readRepoJson(repoDir, keys.source);
    const bundleId = keys.bundleId ?? 'us';
    const entry = `culture/${bundleId}.json`;
    zip.addFile(entry, Buffer.from(`${JSON.stringify(document, null, 2)}\n`, 'utf8'));
    cultureKeys.push(keys.bundleId ? { entry, bundleId: keys.bundleId } : { entry });
  }

  const navigationPatches: NonNullable<PackageManifest['capabilities']['navigation_patches']> = [];
  for (const patch of repo.navigationPatches ?? []) {
    const document = readRepoJson(repoDir, patch.source);
    const entry = `platform/navigation-patches/${patch.navigationId}.json`;
    zip.addFile(entry, Buffer.from(`${JSON.stringify(document, null, 2)}\n`, 'utf8'));
    navigationPatches.push({ navigationId: patch.navigationId, entry });
  }

  const manifest: PackageManifest = {
    $schemaVersion: '1.0',
    id: repo.id,
    name: repo.name,
    version: repo.version,
    ...(repo.description ? { description: repo.description } : {}),
    requiredAppVersion: repo.requiredAppVersion,
    dependencies: [],
    capabilities: {
      apis: [],
      ui_components: [],
      ...(uiRoutes.length ? { ui_routes: uiRoutes } : {}),
      db_objects: dbObjects,
      mcp_servers: [],
      edge_models: [],
      edge_apis: [],
      edge_model_studio_meta: [],
      install_hooks: [],
      ...(serverModules.length ? { server_modules: serverModules } : {}),
      ...(apiCatalog.length ? { api_catalog: apiCatalog } : {}),
      ...(agents.length ? { agents } : {}),
      ...(agentSkills.length ? { agent_skills: agentSkills } : {}),
      ...(agentSkillScores.length ? { agent_skill_scores: agentSkillScores } : {}),
      ...(agentEvents.length ? { agent_events: agentEvents } : {}),
      ...(cultureKeys.length ? { culture_keys: cultureKeys } : {}),
      ...(navigationPatches.length ? { navigation_patches: navigationPatches } : {}),
      ...(repo.sessionContext?.length ? { session_context: repo.sessionContext } : {}),
      ...(() => {
        const publicUiModules = [...new Set([
          ...(repo.publicUiModules ?? []),
          ...uiRoutes.filter((route) => route.surface === 'public').map((route) => route.pageKey),
        ])];
        return publicUiModules.length ? { public_ui_modules: publicUiModules } : {};
      })(),
      ...(repo.personalShortcuts?.length ? { personal_shortcuts: repo.personalShortcuts } : {}),
      ...(staticAssets.length ? { static_assets: staticAssets } : {}),
    },
    overridePolicy: { apis: 'deny', ui_components: 'deny', db_objects: 'deny', mcp_servers: 'deny' },
    integrity: { algorithm: 'sha256', artifactHash: computePackageArtifactHashFromZip(zip) },
  };

  const validation = validateManifest(manifest);
  if (!validation.valid) {
    console.error(`Manifest of ${repo.id} is invalid:\n${validation.errors.join('\n')}`);
    process.exit(1);
  }

  // The same check install runs: the catalog is valid and every operation meets the description bar.
  const catalogCheck = checkPackageAssistantContent(
    repo.id,
    manifest,
    (entry) => zip.getEntry(entry)?.getData().toString('utf8') ?? null,
  );
  if (!catalogCheck.ok) {
    console.error(`${catalogCheck.error}\n${catalogCheck.details.join('\n')}`);
    process.exit(1);
  }

  zip.addFile('package.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  const outDir = path.join(repoDir, 'dist');
  fs.mkdirSync(outDir, { recursive: true });
  const zipPath = path.join(outDir, `${repo.id}-${repo.version}.zip`);
  fs.writeFileSync(zipPath, zip.toBuffer());
  console.log(`Packed ${repo.id}@${repo.version}: ${zipPath}`);
  console.log(`  server modules: ${serverModules.length}, ui pages: ${uiRoutes.length}, db objects: ${dbObjects.length}, operations catalog: ${apiCatalog.length}, culture bundles: ${cultureKeys.length}, static assets: ${staticAssets.length}`);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
