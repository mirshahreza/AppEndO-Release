import { transform } from 'esbuild';

/**
 * Transpiles a package-authored TS/TSX/JS source string into CJS for execution inside the
 * isolate engine (`src/core/api/isolate/`). Shared by package API handlers, install hooks,
 * package workflow actions and edge domain actions so all stay on the same esbuild wiring.
 */
export const transpileSandboxSource = async (source: string, entry: string): Promise<string> => {
  const shouldTranspile = entry.endsWith('.ts')
    || entry.endsWith('.tsx')
    || /\bexport\b/.test(source)
    || /\bimport\b/.test(source);
  if (!shouldTranspile) {
    return source;
  }
  const loader = entry.endsWith('.tsx') ? 'tsx' : 'ts';
  const result = await transform(source, {
    loader,
    format: 'cjs',
    target: 'node20',
    sourcemap: false,
    legalComments: 'none',
  });
  return result.code;
};
