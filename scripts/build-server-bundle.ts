import esbuild from 'esbuild';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServerBundleSourcePlugin } from './server-bundle-import-meta';
import { loadBuiltServerBundle } from './smoke-server-bundle';
import { assertVerticalProductDistOutput, isVerticalProductProductBuild } from './release-cut/verticalProductSourceExclusion';
import { createDevServerRestarter, shouldWatchDevServerSourcePath } from './dev/devServerRestart';

const root = process.cwd();
const shims = path.join(root, 'scripts', 'server-bundle-shims');
const genericStub = path.join(shims, 'generic-stub.cjs');
const lucideDynamicStub = path.join(shims, 'lucide-react-dynamic.cjs');

const emptyModuleStub = path.join(shims, 'empty-module.cjs');

/** ESM-only or browser-only deps pulled in by bundled designer/runtime TSX — never executed on the server process. */
const CLIENT_STUB_PACKAGES = new Set([
  '@heroui/react',
  '@heroui/styles',
  'react-router-dom',
  'tiptap-markdown',
  '@tiptap/react',
  '@tiptap/starter-kit',
  '@monaco-editor/react',
  'monaco-editor',
  '@fortune-sheet/react',
  'echarts',
  'echarts/core',
  'react-dom/client',
  'react-grid-layout',
  'react-resizable',
]);

const CLIENT_STUB_PREFIXES = [
  '@tiptap/',
  '@fullcalendar/',
  '@fortune-sheet/',
];

const isClientStubPackage = (name: string): boolean => {
  if (CLIENT_STUB_PACKAGES.has(name)) {
    return true;
  }
  if (name.startsWith('react-grid-layout/') || name.startsWith('react-resizable/')) {
    return true;
  }
  return CLIENT_STUB_PREFIXES.some((prefix) => name.startsWith(prefix));
};

const watchMode = process.argv.includes('--watch');

const DEV_SERVER_SOURCE_WATCH_DEBOUNCE_MS = 450;

/** Rebuild when server sources change — not esbuild's full dependency graph (shell/UI TSX). */
function watchDevServerSourceRoots(
  repoRoot: string,
  onFileEvent: (relativePath: string) => void,
): fs.FSWatcher[] {
  const targets = [
    path.join(repoRoot, 'src', 'server'),
    path.join(repoRoot, 'scripts', 'server-bundle-import-meta.ts'),
    path.join(repoRoot, 'scripts', 'release-cut', 'verticalProductSourceExclusion.ts'),
    path.join(repoRoot, 'scripts', 'server-bundle-shims'),
  ];
  const watchers: fs.FSWatcher[] = [];
  for (const target of targets) {
    if (!fs.existsSync(target)) {
      continue;
    }
    const stat = fs.statSync(target);
    if (stat.isDirectory()) {
      watchers.push(
        fs.watch(target, { recursive: true }, (_event, filename) => {
          if (!filename) return;
          const relativePath = path.join(path.relative(repoRoot, target), filename).split(path.sep).join('/');
          if (!shouldWatchDevServerSourcePath(relativePath)) return;
          onFileEvent(relativePath);
        }),
      );
    } else {
      const relative = path.relative(repoRoot, target).split(path.sep).join('/');
      watchers.push(fs.watch(target, () => onFileEvent(relative)));
    }
  }
  return watchers;
}

const run = async (): Promise<void> => {
  const serverDevOutfile = path.join(root, 'dist', 'server.dev.cjs');
  const serverDevBuildingOutfile = path.join(root, 'dist', 'server.dev.building.cjs');
  const outfile = watchMode ? serverDevBuildingOutfile : path.join(root, 'dist', 'server.cjs');
  const restarter = watchMode
    ? createDevServerRestarter({
      nodePath: process.execPath,
      outfile: serverDevOutfile,
      port: Number(process.env.PORT || 1000),
    })
    : null;
  const buildOptions = {
    entryPoints: [path.join(root, 'src', 'server', 'index.ts')],
    outfile,
    bundle: true,
    platform: 'node' as const,
    format: 'cjs' as const,
    packages: 'external' as const,
    sourcemap: watchMode,
    logLevel: watchMode ? ('warning' as const) : ('info' as const),
    alias: {
      '@heroui/react': path.join(shims, 'heroui-react.cjs'),
      '@heroui/styles': path.join(shims, 'heroui-react.cjs'),
      'react-router-dom': path.join(shims, 'react-router-dom.cjs'),
    },
    loader: {
      '.css': 'empty',
      '.png': 'file',
      '.jpg': 'file',
      '.jpeg': 'file',
      '.gif': 'file',
      '.webp': 'file',
      '.svg': 'file',
    },
    define: {
      'import.meta.env.PROD': watchMode ? 'false' : 'true',
      'import.meta.env.DEV': watchMode ? 'true' : 'false',
      'process.env.APPENDO_BUILD_PROFILE': JSON.stringify(process.env.APPENDO_BUILD_PROFILE ?? ''),
    },
    plugins: [
      createServerBundleSourcePlugin(),
      {
        name: 'client-package-stubs',
        setup(build) {
          build.onResolve({ filter: /.*/ }, (args) => {
            if (args.namespace !== 'file' && args.namespace !== '') {
              return undefined;
            }
            if (args.path.startsWith('.') || args.path.startsWith('/')) {
              return undefined;
            }
            if (args.path === 'lucide-react/dynamic' || args.path.startsWith('lucide-react/dynamic/')) {
              return { path: lucideDynamicStub };
            }
            // External package CSS stays as require(...) under packages:'external'; stub it.
            if (/\.css(?:\?.*)?$/i.test(args.path)) {
              return { path: emptyModuleStub };
            }
            if (!isClientStubPackage(args.path)) {
              return undefined;
            }
            return { path: genericStub };
          });
        },
      },
    ],
  };
  if (watchMode) {
    const ctx = await esbuild.context(buildOptions);
    let rebuildQueue: Promise<void> = Promise.resolve();
    let rebuildDebounce: ReturnType<typeof setTimeout> | null = null;
    let pendingReason = 'initial';
    let lastPublishedBundleHash: string | null = null;

    const publishDevServerBundle = (): boolean => {
      if (!fs.existsSync(serverDevBuildingOutfile)) {
        return false;
      }
      const bytes = fs.readFileSync(serverDevBuildingOutfile);
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (hash === lastPublishedBundleHash) {
        console.log('[dev-server] bundle unchanged — skip Node restart');
        return false;
      }
      try {
        execSync(`"${process.execPath}" --check "${serverDevBuildingOutfile}"`, { stdio: 'pipe' });
      } catch {
        console.warn('[dev-server] bundle failed node --check; waiting for next rebuild');
        return false;
      }
      fs.mkdirSync(path.dirname(serverDevOutfile), { recursive: true });
      if (fs.existsSync(serverDevOutfile)) {
        fs.unlinkSync(serverDevOutfile);
      }
      fs.renameSync(serverDevBuildingOutfile, serverDevOutfile);
      lastPublishedBundleHash = hash;
      return true;
    };

    const runRebuild = (reason: string): void => {
      pendingReason = reason;
      if (rebuildDebounce) {
        clearTimeout(rebuildDebounce);
      }
      rebuildDebounce = setTimeout(() => {
        rebuildDebounce = null;
        rebuildQueue = rebuildQueue.then(async () => {
          const result = await ctx.rebuild();
          if (result.errors.length > 0) {
            return;
          }
          if (!publishDevServerBundle()) {
            return;
          }
          console.log(`[dev-server] dist/server.dev.cjs rebuilt (${pendingReason})`);
          restarter?.restart();
        });
      }, DEV_SERVER_SOURCE_WATCH_DEBOUNCE_MS);
    };

    runRebuild('initial');

    const watchers = watchDevServerSourceRoots(root, (relativePath) => runRebuild(relativePath));

    console.log(
      '[dev-server] watching src/server only — UI/layout edits use Vite HMR without recycling Node.',
    );
    const shutdown = (): void => {
      for (const watcher of watchers) {
        watcher.close();
      }
      restarter?.stop();
      void ctx.dispose().finally(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    await new Promise(() => undefined);
  }
  await esbuild.build(buildOptions);
  // Installed servers have no scripts/ folder, so the operator's way back in ships next to the server.
  await esbuild.build({
    ...buildOptions,
    entryPoints: [path.join(root, 'scripts', 'admin-reset-second-factor.ts')],
    outfile: path.join(root, 'dist', 'reset-second-factor.cjs'),
  });
  loadBuiltServerBundle(root);
  if (isVerticalProductProductBuild()) {
    assertVerticalProductDistOutput(path.join(root, 'dist'), path.join(root, 'package.json'));
    const bundle = fs.readFileSync(path.join(root, 'dist', 'server.cjs'), 'utf8');
    if (bundle.includes('require("qrcode")') || bundle.includes("require('qrcode')")) {
      throw new Error('private-vertical server bundle still requires qrcode.');
    }
  }
  console.log('[build-server-bundle] dist/server.cjs loaded in Node.');
};

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[build-server-bundle] Failed:', message);
  process.exit(1);
});
