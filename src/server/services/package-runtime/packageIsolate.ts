/**
 * Shared bits of the three package runtimes (API handlers, install hooks, workflow actions) on the
 * isolate engine (`src/core/api/isolate/`, QuickJS in WebAssembly on the worker pool). Each runtime
 * has its own prelude and host capabilities; this file only holds what they share.
 */

/** Isolate heap limit for package code (the Server Function default). */
export const PACKAGE_ISOLATE_MEMORY_MB = 128;

/** Prelude fragment: the CommonJS `module` / `exports` pair a package entry file assigns to. */
export const PACKAGE_MODULE_SOURCE = String.raw`
  const module = { exports: {} };
  globalThis.module = module;
  globalThis.exports = module.exports;
`;

/**
 * Wraps a transpiled package entry file: runs it, takes its default export (or `module.exports`),
 * checks that it is a function and calls it with `callArgs` (source text, e.g. `req, res`). The
 * awaited return value goes to `onResult` when given (source text of a function the prelude defined).
 */
export const wrapPackageEntry = (
  compiledCode: string,
  options: { kind: string; callArgs: string; onResult?: string },
): string => `(async () => {
${compiledCode}
  const __packageEntry = module.exports?.default ?? module.exports;
  if (typeof __packageEntry !== 'function') {
    throw new Error(${JSON.stringify(`${options.kind} must export a default async function.`)});
  }
  const __packageResult = await __packageEntry(${options.callArgs});
  ${options.onResult ? `${options.onResult}(__packageResult);` : ''}
})()`;

export const clampPackageTimeoutMs = (value: number): number => Math.min(60_000, Math.max(1_000, value));
