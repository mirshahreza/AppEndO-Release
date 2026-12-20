import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'esbuild';
import {
  VERTICAL_PRODUCT_EXCLUDE_START,
  isVerticalProductProductBuild,
  stripVerticalProductProductExcludeBlocks,
} from './verticalProductSourceExclusion';

/** Drop optional-product/optional-product import blocks before esbuild resolves them. */
export function verticalProductVerticalEsbuildPlugin(env: NodeJS.ProcessEnv = process.env): Plugin {
  return {
    name: 'private-vertical-exclude-vertical',
    setup(build) {
      if (!isVerticalProductProductBuild(env)) return;
      build.onLoad({ filter: /\.(tsx?|jsx?|mjs)$/ }, async (args) => {
        if (args.path.includes(`${path.sep}node_modules${path.sep}`)) return undefined;
        const source = await fs.promises.readFile(args.path, 'utf8');
        if (!source.includes(VERTICAL_PRODUCT_EXCLUDE_START)) return undefined;
        const loader = path.extname(args.path).slice(1);
        const allowed = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs']);
        if (!allowed.has(loader)) return undefined;
        return {
          contents: stripVerticalProductProductExcludeBlocks(source),
          loader: loader as 'ts',
        };
      });
    },
  };
}
