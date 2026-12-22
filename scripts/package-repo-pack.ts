#!/usr/bin/env tsx
/**
 * Packs a package repository (AppEndO-Pkg-*) into an installable ZIP.
 *
 * Usage: npm run package:pack -- <package-repo-dir>
 *
 * Reads `appendo.package.json` in the repo:
 *   id, name, version, requiredAppVersion, description,
 *   serverModules: [{ id, source }]   — TypeScript entry exporting mount(router, context)
 *   uiPages:       [{ pageKey, entry, route }] — must pass the UI check (package-ui-check.ts: the P0
 *                  rules of the UI touchstone, ui-design-system §11) or the ZIP is refused
 *   dbObjects:     [CapabilityDbObject] — script paths relative to the repo
 *   apiCatalog:    path of the chat operation catalog (appendo-package-api-catalog JSON); every operation
 *                  must meet the chat description bar with the titles and examples in cultureKeys
 *   cultureKeys:   [{ source, bundleId? }] — JSON of translation keys, one per bundle (us, ir, iq)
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
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import * as esbuild from 'esbuild';
import { computePackageArtifactHashFromZip } from '../src/core/packages/packageArtifactHash';
import { checkPackageApiCatalogDescriptions } from '../src/core/packages/packageApiCatalogDescriptions';
import {
  validateManifest,
  type CapabilityDbObject,
  type PackageManifest,
} from '../src/core/packages/PackageManifestValidator';
import { checkPackageUiPages, formatPackageUiFindings } from './package-ui-check';

type RepoManifest = {
  id: string;
  name: string;
  version: string;
  requiredAppVersion: string;
  description?: string;
  serverModules?: Array<{ id: string; source: string }>;
  uiPages?: Array<{
    pageKey: string;
    entry: string;
    route?: string;
    surface?: 'studio' | 'personal' | 'public';
    suggestedRoutePattern?: string;
    /** Inline npm deps (except React / router / query, which stay host globals). Needed for Word. */
    bundleNpm?: boolean;
  }>;
  dbObjects?: CapabilityDbObject[];
  apiCatalog?: string;
  cultureKeys?: Array<{ source: string; bundleId?: string }>;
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

const uiCssInjectPlugin: esbuild.Plugin = {
  name: 'appendo-package-ui-css-inject',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, (args) => {
      const css = fs.readFileSync(args.path, 'utf8');
      const id = `pkg-css-${createHash('sha1').update(args.path).digest('hex').slice(0, 12)}`;
      return {
        loader: 'js',
        contents: [
          `const id = ${JSON.stringify(id)};`,
          'if (typeof document !== "undefined" && !document.getElementById(id)) {',
          '  const el = document.createElement("style");',
          '  el.id = id;',
          `  el.textContent = ${JSON.stringify(css)};`,
          '  document.head.appendChild(el);',
          '}',
          'export default {};',
        ].join('\n'),
      };
    });
  },
};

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
      packages: 'external',
      plugins: [serverHostExternalPlugin],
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
          plugins: [uiHostAliasPlugin, uiCssInjectPlugin, uiOptionalPeerStubPlugin],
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
      ...(cultureKeys.length ? { culture_keys: cultureKeys } : {}),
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
  const catalogCheck = checkPackageApiCatalogDescriptions(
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
