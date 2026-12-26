import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';
import { collectAppLucideIcons } from './scripts/vite/appLucideIcons';
import { lucideIconManualChunk } from './scripts/vite/lucideManualChunk';
import { entrySizeBudgetPlugin } from './scripts/vite/entrySizeBudgetPlugin';
import { fortuneSheetWithoutEval } from './scripts/vite/fortuneSheetWithoutEval';
import { fixReactDoodleSvgProps } from './scripts/vite/fixReactDoodleSvgProps';
import { monacoAssetsPlugin } from './scripts/vite/monacoAssetsPlugin';
import { prodIndexHtmlPlugin } from './scripts/vite/prodIndexHtmlPlugin';
import { tablerIconBucketsPlugin, tablerIconChunk } from './scripts/vite/tablerIconBucketsPlugin';
import { sharedUiBarrelPlugin } from './scripts/vite/sharedUiBarrelPlugin';
import { readViteDevSettings } from './src/server/config/settingsFile';
import { resolvePreferredHmrPort } from './src/server/utils/devHmr';
import { VERTICAL_PRODUCT_EXCLUDE_START, isVerticalProductProductBuild, stripVerticalProductProductExcludeBlocks } from './scripts/release-cut/verticalProductSourceExclusion';

export default defineConfig(() => {
  const { enableHmr, serverPort, hmrPort } = readViteDevSettings();
  const resolvedHmrPort = resolvePreferredHmrPort(serverPort, hmrPort);
  const expressDevTarget = process.env.APPEND_O_VITE_CHILD === '1'
    ? `http://127.0.0.1:${Number(process.env.APPEND_O_DEV_CLIENT_PORT) || serverPort}`
    : null;

  let appLucideIcons: Set<string> | undefined;

  return {
    plugins: [
      {
        name: 'private-vertical-exclude-vertical',
        transform(code) {
          if (!isVerticalProductProductBuild() || !code.includes(VERTICAL_PRODUCT_EXCLUDE_START)) return null;
          return stripVerticalProductProductExcludeBlocks(code);
        },
      },
      fixReactDoodleSvgProps(),
      fortuneSheetWithoutEval(),
      prodIndexHtmlPlugin(),
      monacoAssetsPlugin(__dirname),
      sharedUiBarrelPlugin(),
      tablerIconBucketsPlugin(__dirname),
      entrySizeBudgetPlugin(),
      react(),
      tailwindcss(),
      // `ANALYZE=1 npm run build` emits dist/stats.html — a real chunk-graph treemap (source,
      // gzip/brotli size, which chunk pulls in what) instead of guessing from grep. Off by
      // default so normal builds don't pay the analysis cost or ship the report.
      ...(process.env.ANALYZE ? [visualizer({
        filename: 'stats.html',
        gzipSize: true,
        brotliSize: true,
        template: 'treemap',
      })] : []),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'assets/appendo/brand/favicon.ico',
          'assets/appendo/brand/appendo-app-icon-light.svg',
          'assets/appendo/brand/appendo-app-icon-light-180.png',
          'fonts/dancing-script-latin-700-normal.woff2',
        ],
        manifest: false,
        workbox: {
          // Precache only `includeAssets`. Every style sheet, font and picture together is 5.4 MB, which
          // would download during the first open; hashed files already stay in the browser cache.
          globPatterns: [],
          // index.html is not precached: a stale shell pins old hashed chunks after a deploy. So there
          // is no page to fall back to either: naming one makes the worker throw at start, and then it
          // caches nothing at all.
          navigateFallback: null,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
          // Dev serves assets from Vite memory, not dev-dist — suppress harmless workbox glob warnings.
          suppressWarnings: true,
        },
      }),
    ],
    define: {
      'process.env.APPENDO_BUILD_PROFILE': JSON.stringify(process.env.APPENDO_BUILD_PROFILE ?? ''),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
      // Chart host registers renderers via `echarts/core` `use()`. Duplicated copies
      // leave init() without CanvasRenderer and the plot box stays blank.
      dedupe: ['echarts', 'react', 'react-dom', '@tanstack/react-query'],
    },
    optimizeDeps: {
      holdUntilCrawlEnd: true,
      // Never let Vite pull the local embeddings stack into dep optimization — it can
      // pin multi‑GB RAM inside the same Node process that serves the SPA and freeze /api/boot.
      exclude: [
        '@huggingface/transformers',
        'onnxruntime-node',
        'onnxruntime-web',
      ],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react-router-dom',
        '@tanstack/react-query',
        'echarts/core',
        'echarts/charts',
        'echarts/components',
        'echarts/features',
        'echarts/renderers',
        '@fortune-sheet/react',
        'lucide-react',
        '@monaco-editor/react',
      ],
      // This app pre-bundles ~380 client dependencies (monaco-editor, mermaid, xyflow, tiptap,
      // heroui, multiple icon packs...). Any vite.config.ts/lockfile change invalidates
      // node_modules/.vite/deps and forces a full cold re-optimization on the next dev start,
      // which can take minutes — during which every request silently hangs with zero server log
      // output, looking exactly like a broken/hung server. These hooks make that wait visible.
      esbuildOptions: {
        plugins: [{
          name: 'appendo-optimize-deps-progress-log',
          setup(build) {
            build.onStart(() => {
              console.log('[AppEndO] Vite is (re)optimizing dependencies — first load may take a few minutes on a cold cache…');
            });
            build.onEnd(() => {
              console.log('[AppEndO] Vite dependency optimization finished.');
            });
          },
        }],
      },
    },
    server: {
      // Vite child (:port+200) is for HMR/modules only. Browsers that land on it still
      // call same-origin `/api/*`; proxy those to Express on the public dev port.
      ...(expressDevTarget
        ? {
            proxy: {
              '/api': { target: expressDevTarget, changeOrigin: true },
              '/manifest.webmanifest': { target: expressDevTarget, changeOrigin: true },
              '/assets/workspace': { target: expressDevTarget, changeOrigin: true },
              '/assets/platform/pwa': { target: expressDevTarget, changeOrigin: true },
              '/assets/platform/fonts': { target: expressDevTarget, changeOrigin: true },
            },
          }
        : {}),
      // Keep HMR enabled by default for instant UI feedback in development.
      // Child-process Vite (APPEND_O_VITE_CHILD): browser loads modules via Express
      // proxy (:3000) but HMR WebSocket connects directly to the Vite child port
      // (APPEND_O_VITE_HMR_CLIENT_PORT). Proxying WS through Express corrupted frames
      // ("MASK must be set") and left the SPA stuck on the splash.
      // In-process / legacy: separate HMR websocket port near serverPort+100.
      hmr: enableHmr
        ? (process.env.APPEND_O_VITE_CHILD === '1'
          ? {
              host: '127.0.0.1',
              protocol: 'ws',
              clientPort: Number(process.env.APPEND_O_VITE_HMR_CLIENT_PORT)
                || Number(process.env.APPEND_O_DEV_CLIENT_PORT)
                || serverPort,
            }
          : { port: resolvedHmrPort })
        : false,
      // Transform the entry module graph while the API finishes DB/route init so the
      // first browser import() does not pay a cold transform tax on splash.
      warmup: {
        clientFiles: [
          './src/main.tsx',
          './src/App.tsx',
          './src/app/platform/PlatformConfigProvider.tsx',
          './src/app/platform/ExperienceHost.tsx',
          './src/app/platform/PackagePageModule.tsx',
          './src/app/platform/DesignerPublishedPage.tsx',
          './src/app/platform/DesignerPublishedShell.tsx',
          './src/domain/component-designer/designerRuntimePreview.tsx',
          './src/shared/ui/MonacoEditorPanel.tsx',
        ],
      },
      // Ignore server-side runtime artifacts (server functions, designer drafts, plugin storage),
      // install-time settings writes, and SQLite files.
      watch: {
        ignored: [
          '**/*.sqlite',
          '**/*.sqlite-*',
          '**/database.sqlite*',
          '**/runtime/**',
          '**/workspace/**',
          '**/packages-storage/**',
          '**/.appendo-private-vertical-staging/**',
          '**/docs/**',
          '**/logs/**',
          '**/__tests__/**',
          '**/*.test.ts',
          '**/*.test.tsx',
          // Server-only trees — watching them caused full client page reloads and thrash.
          '**/src/server/**',
          'settings.json',
        ],
      },
    },
    build: {
      reportCompressedSize: false,
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        output: {
          // Rollup gives every helper shared by a different set of pages its own file. Without a floor
          // the first open asks for hundreds of files under 3 KB, and HTTP/1.1 fetches six at a time.
          // Rollup joins small files only where that runs no extra code early.
          experimentalMinChunkSize: 20_000,
          manualChunks(id, { getModuleInfo }) {
            const normalized = id.replace(/\\/g, '/');
            // three and the spreadsheet libraries stay out of the shared first-load
            // chunk. Do not also park designerExportFileBuilders here: the shell
            // entry reaches that module, and grouping it with exceljs preloads
            // the whole FortuneSheet chunk. The dynamic import of the builders
            // still loads the xlsx chunk only when an export runs.
            if (
              normalized.includes('/node_modules/three/')
              || normalized.includes('/node_modules/three-stdlib/')
            ) {
              return 'three';
            }
            if (
              normalized.includes('/node_modules/xlsx/')
              || normalized.includes('/node_modules/exceljs/')
            ) {
              return 'xlsx';
            }
            // Shared CommonJS helpers: left alone, they land in the largest chunk that uses them
            // (the compiler), and every other user then downloads that chunk.
            if (/commonjsHelpers|commonjs-dynamic-modules/.test(normalized)) {
              return 'vendor-react';
            }
            const tablerChunk = tablerIconChunk(id, getModuleInfo(id)?.importers ?? []);
            if (tablerChunk) {
              return tablerChunk;
            }
            if (!normalized.includes('node_modules')) {
              return undefined;
            }
            // Parses designer code (TypeScript 6 API; TypeScript 7 ships none). Only the designer needs it.
            if (normalized.includes('/node_modules/typescript-api/')) {
              return 'typescript-api';
            }
            if (normalized.includes('@monaco-editor') || normalized.includes('monaco-editor')) {
              return 'monaco';
            }
            if (normalized.includes('/echarts/') || normalized.includes('/zrender/')) {
              return 'echarts';
            }
            if (id.includes('@solar-icons/react')) {
              return 'solar-icons';
            }
            if (id.includes('@phosphor-icons/react')) {
              return 'phosphor-icons';
            }
            // Icons named in code share one small chunk. The rest of the catalog stays with
            // the code that looks icons up by name, or in short lazy buckets.
            if (normalized.includes('/lucide-react/dist/esm/icons/')) {
              const info = getModuleInfo(id);
              return lucideIconManualChunk(
                id,
                info?.importers ?? [],
                info?.dynamicImporters ?? [],
                appLucideIcons ??= collectAppLucideIcons(__dirname),
              );
            }
            // Do not force HeroUI into one shared chunk. That made the first
            // Studio route download every HeroUI widget used anywhere in the app.
            if (id.includes('@tanstack/react-query')) {
              return 'tanstack-query';
            }
            if (id.includes('@tanstack/react-virtual')) {
              return 'tanstack-virtual';
            }
            if (id.includes('framer-motion')) {
              return 'motion';
            }
            if (normalized.includes('/node_modules/three/') || normalized.includes('/node_modules/three-stdlib/')) {
              return 'three';
            }
            if (id.includes('@iconify')) {
              return 'iconify';
            }
            if (
              normalized.includes('/node_modules/react-dom/')
              || normalized.includes('/node_modules/react/')
              || normalized.includes('/node_modules/scheduler/')
              || normalized.includes('/node_modules/react-router/')
              || normalized.includes('/node_modules/react-router-dom/')
            ) {
              return 'vendor-react';
            }
            if (normalized.includes('/node_modules/zod/')) {
              return 'vendor-zod';
            }
            return undefined;
          },
        },
      },
    },
  };
});
