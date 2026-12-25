import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { MONACO_VERSION, MONACO_VS_PATH } from '../../src/shared/ui/monacoAssets';

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf',
};

/** Editor menus stay in English, so the other languages (about 2 MB) are left out. */
const isUnusedFile = (relative: string): boolean => /^nls\.messages\.[a-z-]+\.js\.js$/.test(relative);

/** Files of the editor to serve, as paths under `vs/`. */
export const listMonacoFiles = (vsRoot: string): string[] => (
  fs.readdirSync(vsRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(vsRoot, path.join(entry.parentPath, entry.name)).replace(/\\/g, '/'))
    .filter((relative) => !isUnusedFile(relative))
    .sort()
);

const resolveVsRoot = (repoRoot: string): string => {
  const packageRoot = path.join(repoRoot, 'node_modules', 'monaco-editor');
  const { version } = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as { version: string };
  if (version !== MONACO_VERSION) {
    throw new Error(`monaco-editor ${version} is installed, but src/shared/ui/monacoAssets.ts names ${MONACO_VERSION}. Change MONACO_VERSION.`);
  }
  return path.join(packageRoot, 'min', 'vs');
};

/** Serves the installed Monaco editor at MONACO_VS_PATH: from node_modules in dev, copied into the build. */
export const monacoAssetsPlugin = (repoRoot: string): Plugin => ({
  name: 'appendo-monaco-assets',
  configureServer(server) {
    const vsRoot = resolveVsRoot(repoRoot);
    const files = new Set(listMonacoFiles(vsRoot));
    server.middlewares.use(MONACO_VS_PATH, (req, res, next) => {
      const relative = decodeURI((req.url ?? '').split('?')[0] ?? '').replace(/^\/+/, '');
      if (!files.has(relative)) {
        next();
        return;
      }
      res.setHeader('Content-Type', CONTENT_TYPES[path.extname(relative)] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      fs.createReadStream(path.join(vsRoot, relative)).pipe(res);
    });
  },
  generateBundle() {
    const vsRoot = resolveVsRoot(repoRoot);
    for (const relative of listMonacoFiles(vsRoot)) {
      this.emitFile({
        type: 'asset',
        fileName: `${MONACO_VS_PATH.slice(1)}/${relative}`,
        source: fs.readFileSync(path.join(vsRoot, relative)),
      });
    }
  },
});
