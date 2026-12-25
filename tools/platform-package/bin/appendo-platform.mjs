#!/usr/bin/env node
/**
 * Bin shipped inside @appendo/platform. Builds and watches one package
 * against this installed tarball. It does not read platform source.
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const platformRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readFlag(argv, name) {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value.`);
  return value;
}

function packageManifest(packageDir) {
  const file = path.join(packageDir, 'appendo.package.json');
  if (!fs.existsSync(file)) return { uiPages: [], serverEntry: '' };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// The public React and React Query APIs, read from the host page runtime (the page and the platform share
// one React). Each name is a binding of the runtime's own export, so components, contexts and hooks are the
// platform's instances.
const REACT_EXPORTS = ["Activity","Children","Component","Fragment","Profiler","PureComponent","StrictMode","Suspense","act","cache","cloneElement","createContext","createElement","createRef","forwardRef","isValidElement","lazy","memo","startTransition","use","useActionState","useCallback","useContext","useDebugValue","useDeferredValue","useEffect","useId","useImperativeHandle","useInsertionEffect","useLayoutEffect","useMemo","useOptimistic","useReducer","useRef","useState","useSyncExternalStore","useTransition","version"];
const REACT_QUERY_EXPORTS = ["CancelledError","HydrationBoundary","InfiniteQueryObserver","IsRestoringProvider","Mutation","MutationCache","MutationObserver","QueriesObserver","Query","QueryCache","QueryClient","QueryClientContext","QueryClientProvider","QueryErrorResetBoundary","QueryObserver","dehydrate","focusManager","hashKey","hydrate","infiniteQueryOptions","isCancelledError","isServer","keepPreviousData","matchMutation","matchQuery","mutationOptions","notifyManager","onlineManager","queryOptions","replaceEqualDeep","skipToken","useInfiniteQuery","useIsFetching","useIsMutating","useIsRestoring","useMutation","useMutationState","usePrefetchInfiniteQuery","usePrefetchQuery","useQueries","useQuery","useQueryClient","useQueryErrorResetBoundary","useSuspenseInfiniteQuery","useSuspenseQueries","useSuspenseQuery"];

function runtimeShim(kind) {
  if (kind === 'react') {
    return [
      'const React = globalThis.__APPENDO_PACKAGE_RUNTIME__?.React;',
      "if (!React) throw new Error('Package UI runtime is not initialized.');",
      'export default React;',
      ...REACT_EXPORTS.map((name) => `export const ${name} = React.${name};`),
    ].join('\n');
  }
  if (kind === 'jsx') {
    return `
const runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__?.ReactJSXRuntime;
export const Fragment = runtime?.Fragment;
export const jsx = (...args) => runtime?.jsx?.(...args);
export const jsxs = (...args) => runtime?.jsxs?.(...args);
export const jsxDEV = (...args) => runtime?.jsxDEV?.(...args);
`;
  }
  return [
    'const query = globalThis.__APPENDO_PACKAGE_RUNTIME__?.ReactQuery;',
    ...REACT_QUERY_EXPORTS.map((name) => `export const ${name} = query?.${name};`),
  ].join('\n');
}

/** The key of a package's client boot module; it is a ui_components entry in the slot core.client.boot (#163). */
const CLIENT_BOOT_KEY = 'client-boot';

async function buildPackage(packageDir) {
  const esbuild = await import('esbuild');
  const manifest = packageManifest(packageDir);
  const buildDir = path.join(packageDir, 'build');
  fs.mkdirSync(path.join(buildDir, 'server'), { recursive: true });
  fs.mkdirSync(path.join(buildDir, 'ui'), { recursive: true });
  const serverModules = [...(manifest.serverModules ?? [])];
  if (serverModules.length === 0 && manifest.serverEntry) {
    serverModules.push({ id: 'main', source: manifest.serverEntry });
  }
  const pages = (manifest.uiPages ?? []).filter((page) => page.entry && page.pageKey);
  // The client boot module (clientBoot: '<file>') builds like a UI page, as ui/client-boot.js (#163).
  if (manifest.clientBoot) pages.push({ pageKey: CLIENT_BOOT_KEY, entry: manifest.clientBoot });
  if (serverModules.length === 0 && pages.length === 0) {
    throw new Error(`${packageDir} has no serverModules, serverEntry, or uiPages in appendo.package.json`);
  }
  const sdk = path.join(platformRoot, 'sdk/sdk/src/index.ts');
  const ui = path.join(platformRoot, 'sdk/ui/src/index.ts');
  // UI pages get React, JSX and React Query from the host page runtime; server modules require the
  // platform's own copies (shared .tsx helpers a server module imports must not need a browser runtime).
  const pluginsFor = (target) => [{
    name: 'appendo-platform-deps',
    setup(build) {
      const hostPrefix = 'appendo-' + 'host:';
      const uiHostPrefix = 'appendo-' + 'ui-' + 'host:';
      const mirrorRoot = path.join(packageDir, 'platform-mirror');
      const mirrorExists = fs.existsSync(mirrorRoot);
      build.onResolve({ filter: new RegExp(`^${hostPrefix}`) }, (args) => ({ path: args.path, external: true }));
      build.onResolve({ filter: new RegExp(`^${uiHostPrefix}`) }, (args) => ({ path: args.path, external: true }));
      build.onResolve({ filter: /^@\// }, (args) => ({ path: args.path, external: true }));
      build.onResolve({ filter: /^\./ }, (args) => {
        if (!mirrorExists || !args.importer) return null;
        const resolved = path.resolve(path.dirname(args.importer), args.path);
        const bare = [resolved, `${resolved}.ts`, `${resolved}.tsx`, `${resolved}.js`, path.join(resolved, 'index.ts')];
        if (bare.some((candidate) => fs.existsSync(candidate))) return null;
        const norm = resolved.split(path.sep).join('/');
        for (const marker of ['/src/', '/scripts/', '/public/']) {
          const index = norm.lastIndexOf(marker);
          if (index < 0) continue;
          const rel = norm.slice(index + 1);
          for (const ext of ['', '.ts', '.tsx', '.js']) {
            const candidate = path.join(mirrorRoot, `${rel}${ext}`);
            if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
            const text = fs.readFileSync(candidate, 'utf8');
            const forwarded = text.match(/from ['"](\.[^'"]+)['"]/);
            if (text.includes('Implementation lives in the') && forwarded) {
              const target = path.resolve(path.dirname(candidate), forwarded[1]);
              if (fs.existsSync(target)) return { path: target };
            }
            return { path: candidate };
          }
          // A UI page reaches the platform through the UI surface (@/x), a server module through the host list.
          if (target === 'ui' && rel.startsWith('src/')) {
            return { path: `${uiHostPrefix}@/${rel.slice(4).replace(/\.(tsx?|jsx?)$/, '')}`, external: true };
          }
          return { path: `${hostPrefix}${rel}`, external: true };
        }
        return null;
      });
      build.onResolve({ filter: /^@appendo\/sdk$/ }, () => ({ path: sdk }));
      build.onResolve({ filter: /^@appendo\/ui$/ }, () => ({ path: ui }));
      if (target !== 'ui') return;
      build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'appendo-shim' }));
      build.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({ path: 'jsx', namespace: 'appendo-shim' }));
      build.onResolve({ filter: /^react\/jsx-dev-runtime$/ }, () => ({ path: 'jsx', namespace: 'appendo-shim' }));
      build.onResolve({ filter: /^@tanstack\/react-query$/ }, () => ({ path: 'query', namespace: 'appendo-shim' }));
      build.onLoad({ filter: /.*/, namespace: 'appendo-shim' }, (args) => ({
        contents: runtimeShim(args.path === 'react' ? 'react' : args.path === 'jsx' ? 'jsx' : 'query'),
        loader: 'js',
      }));
    },
  }];
  for (const serverModule of serverModules) {
    const outfile = path.join(buildDir, 'server', `${serverModule.id}.cjs`);
    await esbuild.build({
      absWorkingDir: packageDir,
      entryPoints: [path.join(packageDir, serverModule.source)],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node20',
      // The platform evaluates a server module as CommonJS without an ESM loader, so import() of a host module
      // must become require().
      supported: { 'dynamic-import': false },
      packages: 'external',
      outfile,
      logLevel: 'silent',
      plugins: pluginsFor('server'),
    });
    console.log(`built ${path.relative(packageDir, outfile)}`);
  }
  for (const page of pages) {
    const outfile = path.join(buildDir, 'ui', `${page.pageKey}.js`);
    await esbuild.build({
      absWorkingDir: packageDir,
      entryPoints: [path.join(packageDir, page.entry)],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      jsx: 'automatic',
      // Images a page imports are inlined, the way Vite gives a page a URL for them.
      loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.gif': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' },
      packages: 'external',
      outfile,
      logLevel: 'silent',
      plugins: pluginsFor('ui'),
    });
    console.log(`built ${path.relative(packageDir, outfile)}`);
  }
  return buildDir;
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

/** Same digest as the platform's packageArtifactHash: every entry but package.json, sorted by name. */
function artifactHash(files) {
  const hash = crypto.createHash('sha256');
  const sorted = [...files].filter((file) => file.name !== 'package.json').sort((a, b) => a.name.localeCompare(b.name));
  sorted.forEach((file, index) => {
    if (index > 0) hash.update('\n');
    hash.update(`${file.name}\0${Buffer.from(file.data).toString('base64')}`);
  });
  return hash.digest('hex');
}

/**
 * Builds the package and writes the installable zip, dist/<id>-<version>.zip: server modules
 * (capabilities.server_modules), UI pages (ui_routes), the package's own files (migrationsDir and
 * files: folders its server code reads at run time, under context.packageDir), its translations
 * (cultureDir: <bundleId>.json key maps, shipped as culture/<bundleId>.json), its portals and
 * navigations (portals: [{ segment, file }], navigations: [{ id, file }]: an experience-manifest portal and a
 * navigation manifest each, shipped as portals/<segment>.json and navigations/<id>.json), its published Designer
 * pages (designerPages: [{ path: '<folder>/<name>', file }], a Designer draft JSON each, shipped as
 * designer/<folder>/<name>.json), its Data API models and APIs (edgeModels: [{ id, file }], edgeApis: [{ id, file }],
 * shipped as edge-models/<id>.json and edge-apis/<id>.json), its database objects (dbObjects: capabilities.db_objects
 * entries whose installScript, uninstallScript and seedScript are files the zip already ships, from migrationsDir or
 * files; the platform runs them on install and uninstall), its client boot module (clientBoot: '<file>', a UI module
 * whose default export runs once before the app renders, shipped as ui/client-boot.js), its static files (staticAssets:
 * [{ assetKey, file, public?, mime? }], shipped under assets/ and served at /api/packages/<id>/assets/<assetKey>),
 * the UI modules a signed-out visitor may load (capabilities.public_ui_modules: uiPages entries with
 * surface: 'public', any pageKey in publicUiModules, and the client boot module; the page must also sit in a portal
 * whose auth is public, because a portal that requires sign-in sends a signed-out visitor to the login page)
 * the operations the assistant may run (apiCatalog, shipped as api-catalog/operations.json), its agents (agents,
 * agentSkills, agentSkillScores, agentEvents, shipped under agents/), the translation keys install puts in the culture
 * bundles (cultureKeys: [{ source, bundleId }]) and the manifest. A field it does not ship stops the pack.
 * Install it with POST /api/packages/upload.
 */
/** The P0 part of the UI touchstone on the package's `uiPages` (scripts/package-ui-check.ts, bundled by the release). */
async function checkPackageUi(packageDir) {
  if (!(packageManifest(packageDir).uiPages ?? []).length) {
    console.log('UI check: no uiPages.');
    return;
  }
  const file = path.join(platformRoot, 'bin/ui-check.mjs');
  if (!fs.existsSync(file)) throw new Error('This @appendo/platform has no UI check. Take a newer release.');
  const { runPackageUiCheck } = await import(pathToFileURL(file).href);
  const { ok, report } = await runPackageUiCheck(packageDir);
  if (!ok) throw new Error(report);
  console.log(report);
}

const loadAgentKit = () => import(pathToFileURL(path.join(platformRoot, 'bin/agent-kit.mjs')).href);
const agentKitDir = path.join(platformRoot, 'agent-kit');

/** A package that moved here with an older update-platform has no kit yet: say so, change nothing. */
async function noticeStaleAgentKit(packageDir) {
  const { installedKitVersion, readKitManifest } = await loadAgentKit();
  const shipped = readKitManifest(agentKitDir)?.platformVersion;
  if (!shipped || installedKitVersion(packageDir) === shipped) return;
  console.log(`The UI agent kit of @appendo/platform ${shipped} is not in this repo. Run: npx appendo-platform sync-agent-kit`);
}

/** Every field of appendo.package.json this packer ships or reads. */
const PACKED_FIELDS = new Set([
  'id', 'name', 'version', 'requiredAppVersion', 'description', 'serverModules', 'serverEntry', 'uiPages', 'clientBoot',
  'publicUiModules', 'staticAssets', 'migrationsDir', 'files', 'cultureDir', 'cultureKeys', 'portals', 'navigations',
  'designerPages', 'edgeModels', 'edgeApis', 'dbObjects', 'apiCatalog', 'agents', 'agentSkills', 'agentSkillScores', 'agentEvents',
]);

/** A field that would be left out of the zip stops the pack: a package must not lose a part without a word. */
function refuseUnpackedFields(repo) {
  const left = Object.keys(repo).filter((field) => field !== '$schema' && !PACKED_FIELDS.has(field));
  for (const item of [...(repo.serverModules ?? []), ...(repo.uiPages ?? [])]) {
    if (item.bundleNpm) left.push(`${item.pageKey ?? item.id}.bundleNpm`);
    if (item.surface === 'personal') left.push(`${item.pageKey}.surface personal`);
    if (item.surface === 'public' && item.allowRoles !== undefined) {
      throw new Error(`${item.pageKey}: allowRoles is only for studio pages; a public page is not limited by role.`);
    }
  }
  if (left.length > 0) {
    throw new Error(`appendo-platform pack does not ship ${left.map((field) => `"${field}"`).join(', ')} from appendo.package.json. Remove it, or pack with "npm run package:pack" in the platform repository.`);
  }
}

/** The check install runs on the manifest, the operations' descriptions and the agents, bundled by the release. */
async function checkPackageContent(manifest, files) {
  const { api_catalog: catalog, agents, agent_skills: skills, agent_events: events, ui_routes: routes } = manifest.capabilities;
  const opensPages = (routes ?? []).some((route) => route.allowRoles !== undefined);
  if (!catalog && !agents && !skills && !events && !opensPages) return;
  const file = path.join(platformRoot, 'bin/content-check.mjs');
  if (!fs.existsSync(file)) throw new Error('This @appendo/platform has no content check. Take a newer release.');
  const { packageContentProblems } = await import(pathToFileURL(file).href);
  const text = new Map(files.map((item) => [item.name, item.data]));
  const problems = packageContentProblems(manifest, (entry) => text.get(entry)?.toString('utf8') ?? null);
  if (problems.length > 0) throw new Error(problems.join('\n'));
}

async function packPackage(packageDir) {
  refuseUnpackedFields(packageManifest(packageDir));
  await checkPackageUi(packageDir);
  const buildDir = await buildPackage(packageDir);
  const repo = packageManifest(packageDir);
  for (const field of ['id', 'name', 'version', 'requiredAppVersion']) {
    if (!repo[field]) throw new Error(`appendo.package.json needs "${field}".`);
  }
  const files = [];
  const add = (name, data) => files.push({ name: name.split(path.sep).join('/'), data });
  const serverModules = (repo.serverModules ?? []).map((serverModule) => {
    const entry = `server/${serverModule.id}.cjs`;
    add(entry, fs.readFileSync(path.join(buildDir, 'server', `${serverModule.id}.cjs`)));
    return { id: serverModule.id, entry };
  });
  const uiComponents = [];
  const publicUiModules = [];
  if (repo.clientBoot) {
    const entry = `ui/${CLIENT_BOOT_KEY}.js`;
    add(entry, fs.readFileSync(path.join(buildDir, 'ui', `${CLIENT_BOOT_KEY}.js`)));
    uiComponents.push({ componentKey: CLIENT_BOOT_KEY, slotId: 'core.client.boot', entry });
    // A signed-out visitor's page needs the package's portal and shell too.
    publicUiModules.push(CLIENT_BOOT_KEY);
  }
  const staticAssets = (repo.staticAssets ?? []).map((asset, index) => {
    if (!/^[a-z][a-z0-9-]{1,63}$/.test(asset?.assetKey ?? '')) {
      throw new Error(`staticAssets[${index}].assetKey must match ^[a-z][a-z0-9-]{1,63}$.`);
    }
    const abs = path.join(packageDir, asset.file ?? '');
    if (!asset.file || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`staticAssets[${index}].file "${asset.file}" does not exist.`);
    }
    const entry = `assets/${asset.assetKey}${path.extname(abs).toLowerCase()}`;
    add(entry, fs.readFileSync(abs));
    return {
      assetKey: asset.assetKey,
      path: entry,
      ...(asset.mime ? { mime: asset.mime } : {}),
      ...(asset.public === true ? { public: true } : {}),
    };
  });
  const uiRoutes = (repo.uiPages ?? []).filter((page) => page.entry && page.pageKey).map((page) => {
    const entry = `ui/${page.pageKey}.js`;
    add(entry, fs.readFileSync(path.join(buildDir, 'ui', `${page.pageKey}.js`)));
    return {
      pageKey: page.pageKey,
      entry,
      suggestedRoutePattern: `packages/${repo.id}/${page.route ?? page.pageKey}`,
      ...(page.allowRoles !== undefined ? { allowRoles: page.allowRoles } : {}),
    };
  });
  // Pages a signed-out visitor may load: uiPages marked surface 'public' (as in the platform's own package
  // pack), plus any key listed in publicUiModules. Each must name a UI page or the client boot module.
  const uiKeys = new Set([...uiRoutes.map((route) => route.pageKey), ...uiComponents.map((item) => item.componentKey)]);
  const publicKeys = [
    ...(repo.uiPages ?? []).filter((page) => page.surface === 'public').map((page) => page.pageKey),
    ...(repo.publicUiModules ?? []),
  ];
  for (const key of publicKeys) {
    if (!uiKeys.has(key)) {
      throw new Error(`Public UI module "${key}" is not a uiPages pageKey${repo.clientBoot ? ` or "${CLIENT_BOOT_KEY}"` : ''}.`);
    }
    if (!publicUiModules.includes(key)) publicUiModules.push(key);
  }
  const ownDirs = [...new Set([repo.migrationsDir, ...(repo.files ?? [])].filter(Boolean))];
  for (const dir of ownDirs) {
    const abs = path.join(packageDir, dir);
    if (!fs.existsSync(abs)) throw new Error(`${dir} (in appendo.package.json) does not exist.`);
    for (const file of listFiles(abs)) add(path.relative(packageDir, file), fs.readFileSync(file));
  }
  if (repo.cultureDir) {
    const abs = path.join(packageDir, repo.cultureDir);
    if (!fs.existsSync(abs)) throw new Error(`${repo.cultureDir} (cultureDir in appendo.package.json) does not exist.`);
    for (const name of fs.readdirSync(abs).filter((entry) => entry.endsWith('.json')).sort()) {
      const text = fs.readFileSync(path.join(abs, name), 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.values(parsed).some((value) => typeof value !== 'string')) {
        throw new Error(`${repo.cultureDir}/${name} must be a map of translation key to text.`);
      }
      add(`culture/${name}`, Buffer.from(text, 'utf8'));
    }
  }
  const readJsonFile = (file, field) => {
    const abs = path.join(packageDir, file);
    if (!fs.existsSync(abs)) throw new Error(`${file} (${field} in appendo.package.json) does not exist.`);
    const text = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
    return { text, json: JSON.parse(text) };
  };
  const cultureKeys = (repo.cultureKeys ?? []).map((keys) => {
    const { text } = readJsonFile(keys.source, 'cultureKeys');
    const entry = `culture/${keys.bundleId ?? 'us'}.json`;
    const packed = files.find((file) => file.name === entry);
    // cultureDir and cultureKeys may name the same file; two different ones would hide each other.
    if (packed && packed.data.toString('utf8') !== text) throw new Error(`cultureKeys "${keys.source}" and cultureDir both give ${entry} with different texts.`);
    if (!packed) add(entry, Buffer.from(text, 'utf8'));
    return keys.bundleId ? { entry, bundleId: keys.bundleId } : { entry };
  });
  const packDocument = (field, entry) => {
    if (!repo[field]) return undefined;
    add(entry, Buffer.from(readJsonFile(repo[field], field).text, 'utf8'));
    return [{ entry }];
  };
  const apiCatalog = packDocument('apiCatalog', 'api-catalog/operations.json');
  const agents = packDocument('agents', 'agents/agents.json');
  const agentSkills = packDocument('agentSkills', 'agents/skills.json');
  const agentSkillScores = packDocument('agentSkillScores', 'agents/skill-scores.json');
  const agentEvents = packDocument('agentEvents', 'agents/events.json');
  const portals = (repo.portals ?? []).map((portal) => {
    const { text, json } = readJsonFile(portal.file, 'portals');
    if (json.segment !== portal.segment) throw new Error(`${portal.file}: segment "${json.segment}" is not "${portal.segment}".`);
    const entry = `portals/${portal.segment}.json`;
    add(entry, Buffer.from(text, 'utf8'));
    return { segment: portal.segment, entry };
  });
  const navigations = (repo.navigations ?? []).map((navigation) => {
    const { text, json } = readJsonFile(navigation.file, 'navigations');
    if (json.id !== navigation.id) throw new Error(`${navigation.file}: id "${json.id}" is not "${navigation.id}".`);
    const entry = `navigations/${navigation.id}.json`;
    add(entry, Buffer.from(text, 'utf8'));
    return { id: navigation.id, entry };
  });
  const designerPages = (repo.designerPages ?? []).map((page) => {
    const { text, json } = readJsonFile(page.file, 'designerPages');
    if (!/^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/.test(page.path ?? '')) {
      throw new Error(`designerPages: path "${page.path}" must be <folder>/<name> in lowercase.`);
    }
    if (!json || typeof json.document !== 'object') throw new Error(`${page.file}: a Designer page needs a document.`);
    const entry = `designer/${page.path}.json`;
    add(entry, Buffer.from(text, 'utf8'));
    return { path: page.path, entry };
  });
  const edgeModels = (repo.edgeModels ?? []).map((model) => {
    const { text, json } = readJsonFile(model.file, 'edgeModels');
    if (json.id !== model.id) throw new Error(`${model.file}: id "${json.id}" is not "${model.id}".`);
    const entry = `edge-models/${model.id}.json`;
    add(entry, Buffer.from(text, 'utf8'));
    return { id: model.id, entry };
  });
  const edgeApis = (repo.edgeApis ?? []).map((api) => {
    const { text, json } = readJsonFile(api.file, 'edgeApis');
    if (json.id !== api.id) throw new Error(`${api.file}: id "${json.id}" is not "${api.id}".`);
    const entry = `edge-apis/${api.id}.json`;
    add(entry, Buffer.from(text, 'utf8'));
    return { id: api.id, edgeModelId: json.edgeModelId, entry };
  });
  const shipped = new Set(files.map((file) => file.name));
  const dbObjects = (repo.dbObjects ?? []).map((item, index) => {
    for (const field of ['objectType', 'objectName', 'installScript']) {
      if (!item?.[field]) throw new Error(`dbObjects[${index}] needs "${field}".`);
    }
    for (const field of ['installScript', 'uninstallScript', 'seedScript']) {
      if (item[field] && !shipped.has(item[field])) {
        throw new Error(`dbObjects[${index}].${field} "${item[field]}" is not in the package (put it under migrationsDir or files).`);
      }
    }
    const { objectType, objectName, installScript, uninstallScript, seedScript, installMode, targetDataSource, rerunnable } = item;
    return {
      objectType,
      objectName,
      installScript,
      ...(uninstallScript ? { uninstallScript } : {}),
      ...(seedScript ? { seedScript } : {}),
      ...(installMode ? { installMode } : {}),
      ...(targetDataSource ? { targetDataSource } : {}),
      ...(rerunnable === true ? { rerunnable: true } : {}),
    };
  });
  const manifest = {
    $schemaVersion: '1.0',
    id: repo.id,
    name: repo.name,
    version: repo.version,
    ...(repo.description ? { description: repo.description } : {}),
    requiredAppVersion: repo.requiredAppVersion,
    dependencies: [],
    capabilities: {
      apis: [],
      ui_components: uiComponents,
      ...(uiRoutes.length ? { ui_routes: uiRoutes } : {}),
      ...(portals.length ? { portals } : {}),
      ...(navigations.length ? { navigations } : {}),
      ...(designerPages.length ? { designer_pages: designerPages } : {}),
      db_objects: dbObjects,
      mcp_servers: [],
      edge_models: edgeModels,
      edge_apis: edgeApis,
      edge_model_studio_meta: [],
      install_hooks: [],
      ...(serverModules.length ? { server_modules: serverModules } : {}),
      ...(apiCatalog ? { api_catalog: apiCatalog } : {}),
      ...(agents ? { agents } : {}),
      ...(agentSkills ? { agent_skills: agentSkills } : {}),
      ...(agentSkillScores ? { agent_skill_scores: agentSkillScores } : {}),
      ...(agentEvents ? { agent_events: agentEvents } : {}),
      ...(cultureKeys.length ? { culture_keys: cultureKeys } : {}),
      ...(publicUiModules.length ? { public_ui_modules: publicUiModules } : {}),
      ...(staticAssets.length ? { static_assets: staticAssets } : {}),
    },
    overridePolicy: { apis: 'deny', ui_components: 'deny', db_objects: 'deny', mcp_servers: 'deny' },
    integrity: { algorithm: 'sha256', artifactHash: artifactHash(files) },
  };
  await checkPackageContent(manifest, files);
  const { default: AdmZip } = await import('adm-zip');
  const zip = new AdmZip();
  for (const file of files) zip.addFile(file.name, file.data);
  zip.addFile('package.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  const outDir = path.join(packageDir, 'dist');
  fs.mkdirSync(outDir, { recursive: true });
  const zipPath = path.join(outDir, `${repo.id}-${repo.version}.zip`);
  fs.writeFileSync(zipPath, zip.toBuffer());
  console.log(`packed ${path.relative(packageDir, zipPath)}: ${serverModules.length} server module(s), ${uiRoutes.length} UI page(s), ${files.length - serverModules.length - uiRoutes.length} own file(s)${apiCatalog ? ', operations catalog' : ''}`);
  return zipPath;
}

function watchPackage(packageDir, onChange) {
  const roots = ['ui', 'impl', 'server', 'designer']
    .map((name) => path.join(packageDir, name))
    .filter((dir) => fs.existsSync(dir));
  const watchers = roots.map((root) => fs.watch(root, { recursive: true }, (_event, filename) => {
    const name = String(filename ?? '');
    if (!name || name.includes('node_modules') || name.split(path.sep).includes('build')) return;
    onChange();
  }));
  return { close() { for (const watcher of watchers) watcher.close(); } };
}

async function dev(packageDir) {
  let timer;
  const rebuild = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      buildPackage(packageDir).catch((error) => {
        console.error(error instanceof Error ? error.message : error);
      });
    }, 200);
  };
  const buildDir = await buildPackage(packageDir);
  const server = path.join(platformRoot, 'dist/server.cjs');
  if (!fs.existsSync(server)) {
    console.error('Prebuilt dist/server.cjs is not in this @appendo/platform package.');
    process.exit(1);
  }
  console.log(`appendo-platform dev package=${packageDir} build=${buildDir}`);
  const child = spawn(process.execPath, [server], {
    cwd: platformRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV || 'production',
      APPENDO_DEV_PACKAGE: packageDir,
      APPENDO_DEV_PACKAGE_BUILD: buildDir,
    },
  });
  const watcher = watchPackage(packageDir, rebuild);
  const stop = () => {
    watcher.close();
    child.kill();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.on('exit', (code) => process.exit(code ?? 0));
}

/**
 * Builds or upgrades the platform database named in settings.json, from db/ in this tarball. The same order as a
 * deploy (`appendo-server.sh db`): on a database with no user table, the empty-database bootstrap (control-plane
 * baseline, init, feature tables, admin stub), then the numbered platform steps; a second apply picks up steps that
 * were held back. Packages install their own schema, so the private-vertical core is left out.
 * The database password comes from the environment (passwordEnvKey, or passwordCipher with APPENDO_CREDENTIAL_MASTER_KEY).
 */
function db(argv) {
  const settings = path.resolve(readFlag(argv, '--settings') ?? 'settings.json');
  if (!fs.existsSync(settings)) throw new Error(`${settings} does not exist. Pass --settings <settings.json>.`);
  const dbDir = path.join(platformRoot, 'db');
  const runnerFile = path.join(dbDir, 'appendo-db.cjs');
  if (!fs.existsSync(runnerFile)) throw new Error(`This @appendo/platform has no ${path.relative(platformRoot, runnerFile)}. Take a newer release.`);
  const env = { ...process.env, APPENDO_SETTINGS_PATH: settings };
  const node = (args, options = {}) => spawnSync(process.execPath, args, { stdio: 'inherit', env, ...options }).status ?? 1;
  const runner = (...args) => node([runnerFile, ...args, '--settings', settings, '--steps', dbDir]);
  const task = path.join(dbDir, 'tasks', 'bootstrap-empty-database.cjs');
  if (fs.existsSync(task) && runner('is-empty') === 0) {
    if (runner('check-target') !== 0) throw new Error('Empty-database bootstrap refused: the target check failed.');
    console.log('db: empty database; empty-database bootstrap');
    const baseline = path.join(dbDir, 'baseline', '0000_baseline.sql');
    const status = node(['-r', path.join(dbDir, 'tasks', 'no-legacy-guard.cjs'), task, baseline], {
      cwd: platformRoot,
      env: { ...env, APPENDO_DB_BASELINE: baseline, APPENDO_DB_BOOTSTRAP_VERTICAL: '0' },
    });
    if (status !== 0) throw new Error('Empty-database bootstrap failed.');
  }
  if (runner('apply') !== 0 || runner('apply') !== 0) throw new Error('Applying the platform database steps failed.');
  console.log('db: done');
}

/** Removes two-step sign-in from an account: for the last administrator, without the phone and the recovery codes. */
function resetSecondFactor(argv) {
  const username = argv[1];
  if (!username || username.startsWith('-')) throw new Error('Usage: appendo-platform reset-second-factor <username> [--settings <settings.json>]');
  const settings = path.resolve(readFlag(argv, '--settings') ?? 'settings.json');
  if (!fs.existsSync(settings)) throw new Error(`${settings} does not exist. Pass --settings <settings.json>.`);
  const script = path.join(platformRoot, 'dist', 'reset-second-factor.cjs');
  if (!fs.existsSync(script)) throw new Error('This @appendo/platform has no dist/reset-second-factor.cjs. Take a newer release.');
  const env = { ...process.env, APPENDO_SETTINGS_PATH: settings };
  process.exitCode = spawnSync(process.execPath, [script, username], { stdio: 'inherit', env }).status ?? 1;
}

const argv = process.argv.slice(2);
const command = argv[0];
const packageDir = path.resolve(readFlag(argv, '--package') ?? '.');

if (command === 'check-platform-update' || command === 'update-platform') {
  const update = await import(pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'platform-update.mjs')).href);
  const { file, pkg } = update.readPackageJson(packageDir);
  const tokenEnv = readFlag(argv, '--token-env');
  const tags = await update.listPublishedPlatformVersions({ token: tokenEnv ? process.env[tokenEnv] : undefined });
  const report = update.checkPlatformUpdate(pkg, tags);
  if (command === 'check-platform-update') {
    console.log(update.formatCheck(report));
    process.exit(0);
  }
  const version = readFlag(argv, '--version') ?? report.latest;
  const before = update.readPinnedPlatform(pkg)?.version ?? 'unset';
  const integrity = await update.verifyPlatformTarball(version, { token: tokenEnv ? process.env[tokenEnv] : undefined });
  update.writePackageJson(file, update.applyPlatformDependency(pkg, version));
  console.log(`updated @appendo/platform ${before} -> ${version}`);
  update.npmInstall(packageDir);
  update.assertInstalledIntegrity(packageDir, integrity);
  // The kit belongs to the version just installed, not to this (older) running copy.
  const installed = path.join(packageDir, 'node_modules/@appendo/platform');
  if (fs.existsSync(path.join(installed, 'agent-kit/kit.json'))) {
    const sync = spawnSync(process.execPath, [path.join(installed, 'bin/appendo-platform.mjs'), 'sync-agent-kit', '--package', packageDir], { stdio: 'inherit' });
    if (sync.status !== 0) throw new Error('Copying the agent kit failed.');
  }
  console.log('npm install finished. The changes are not committed.');
  process.exit(0);
} else if (command === 'sync-agent-kit') {
  try {
    const { formatSync, syncAgentKit } = await loadAgentKit();
    console.log(formatSync(syncAgentKit(packageDir, agentKitDir)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
} else if (command === 'ui-check') {
  checkPackageUi(packageDir).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
} else if (command === 'build') {
  buildPackage(packageDir).then(() => noticeStaleAgentKit(packageDir)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
} else if (command === 'pack') {
  packPackage(packageDir).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
} else if (command === 'db') {
  try {
    db(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
} else if (command === 'reset-second-factor') {
  try {
    resetSecondFactor(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
} else if (command === 'dev') {
  dev(packageDir).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
} else {
  console.error('Usage: appendo-platform <build|pack|ui-check|dev|db|reset-second-factor|check-platform-update|update-platform|sync-agent-kit> [--package <dir>] [--settings <settings.json>] [--version X.Y.Z]');
  process.exit(1);
}
