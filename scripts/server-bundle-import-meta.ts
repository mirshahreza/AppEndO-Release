import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'esbuild';
import {
  VERTICAL_PRODUCT_EXCLUDE_START,
  isVerticalProductProductBuild,
  stripVerticalProductProductExcludeBlocks,
} from './release-cut/verticalProductSourceExclusion';

const IMPORT_META_URL = 'import.meta.url';
const IMPORT_META_DIRNAME = 'import.meta.dirname';
const IMPORT_META_FILENAME = 'import.meta.filename';

const loaderFor = (filePath: string): 'ts' | 'tsx' | 'js' | 'jsx' => {
  if (filePath.endsWith('.tsx') || filePath.endsWith('.mtsx')) return 'tsx';
  if (filePath.endsWith('.jsx')) return 'jsx';
  if (filePath.endsWith('.ts') || filePath.endsWith('.mts') || filePath.endsWith('.cts')) return 'ts';
  return 'js';
};

export function rewriteBundledImportMetaInSource(contents: string, absolutePath: string, cwd: string): string {
  const needsRewrite = contents.includes(IMPORT_META_URL)
    || contents.includes(IMPORT_META_DIRNAME)
    || contents.includes(IMPORT_META_FILENAME);
  if (!needsRewrite) {
    return contents;
  }

  const relativePath = path.relative(cwd, absolutePath).split(path.sep).join('/');
  const fileExpr = `require("node:path").resolve(process.cwd(), ${JSON.stringify(relativePath)})`;
  const urlExpr = `require("node:url").pathToFileURL(${fileExpr}).href`;
  const dirExpr = `require("node:path").dirname(${fileExpr})`;

  let next = contents.split(IMPORT_META_FILENAME).join(fileExpr);
  next = next.split(IMPORT_META_DIRNAME).join(dirExpr);
  next = next.split(IMPORT_META_URL).join(urlExpr);
  return next;
}

/**
 * CJS bundles have no real `import.meta`. Rewrites each source file's meta to the original
 * path relative to the process working directory (the repo / release source root).
 * When `APPENDO_BUILD_PROFILE=private-vertical`, also strips marked optional-product/optional-product blocks in the same pass
 * so import.meta rewrites are not skipped by a second onLoad handler.
 */
export const createServerBundleSourcePlugin = (env: NodeJS.ProcessEnv = process.env): Plugin => ({
  name: 'server-bundle-source',
  setup(build) {
    build.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async (args) => {
      if (args.path.includes(`${path.sep}node_modules${path.sep}`)) {
        return undefined;
      }

      let contents: string;
      try {
        contents = await fs.promises.readFile(args.path, 'utf8');
      } catch {
        return undefined;
      }

      const original = contents;
      if (isVerticalProductProductBuild(env) && contents.includes(VERTICAL_PRODUCT_EXCLUDE_START)) {
        contents = stripVerticalProductProductExcludeBlocks(contents);
      }
      contents = rewriteBundledImportMetaInSource(contents, args.path, process.cwd());
      if (contents === original) {
        return undefined;
      }

      return { contents, loader: loaderFor(args.path) };
    });
  },
});

/** @deprecated Use createServerBundleSourcePlugin — kept for tests and imports. */
export const createBundledImportMetaPlugin = (): Plugin => createServerBundleSourcePlugin();