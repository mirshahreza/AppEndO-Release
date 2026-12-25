import type { Plugin } from 'vite';

/**
 * The entry chunk blocks every first open. It was 5.3 MB before the shared UI index, the icon set and
 * the rich-text editor were kept out of it, and 1.6 MB before the English catalog was; now it is about
 * 0.8 MB. One careless import brings megabytes back, so the build stops above this size.
 */
export const ENTRY_CHUNK_MAX_BYTES = 1_000_000;

export type BuiltChunk = {
  fileName: string;
  isEntry: boolean;
  bytes: number;
  modules: ReadonlyArray<{ id: string; bytes: number }>;
};

/** Null when the entry fits. Otherwise a message that names the largest modules in it. */
export function entrySizeProblem(chunks: readonly BuiltChunk[], maxBytes = ENTRY_CHUNK_MAX_BYTES): string | null {
  const tooLarge = chunks.find((chunk) => chunk.isEntry && chunk.bytes > maxBytes);
  if (!tooLarge) return null;
  const largest = [...tooLarge.modules]
    .sort((left, right) => right.bytes - left.bytes)
    .slice(0, 8)
    .map((module) => `  ${Math.round(module.bytes / 1024)} KB ${module.id.replace(/\\/g, '/').replace(/^.*\/(src|node_modules)\//, '$1/')}`);
  return [
    `${tooLarge.fileName} is ${(tooLarge.bytes / 1e6).toFixed(2)} MB; the entry may be at most ${(maxBytes / 1e6).toFixed(2)} MB.`,
    'Something heavy is now imported statically on the way from src/main.tsx. Load it with React.lazy or import().',
    'Largest modules in the entry (before minification):',
    ...largest,
  ].join('\n');
}

export function entrySizeBudgetPlugin(): Plugin {
  return {
    name: 'appendo-entry-size-budget',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).flatMap((output) => (output.type === 'chunk'
        ? [{
          fileName: output.fileName,
          isEntry: output.isEntry,
          bytes: Buffer.byteLength(output.code),
          modules: Object.entries(output.modules).map(([id, info]) => ({ id, bytes: info.renderedLength })),
        }]
        : []));
      const problem = entrySizeProblem(chunks);
      if (problem) this.error(problem);
    },
  };
}
