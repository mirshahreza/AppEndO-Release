import type { Plugin } from 'vite';

/** `src/shared/ui/index.ts` only re-exports; it runs nothing of its own. */
export function isSharedUiBarrel(moduleId: string): boolean {
  return /\/src\/shared\/ui\/index\.ts$/.test(moduleId.replace(/\\/g, '/').replace(/\?.*$/, ''));
}

/**
 * Lets Rollup link an import from `shared/ui` straight to the file that defines it. Without this,
 * one import of a button through the barrel keeps every module the barrel names in the same load:
 * the bar code reader, the rich-text editor and the diagram layout ended up in the entry chunk.
 * The defining modules keep their own side effects (styles, registrations).
 */
export function sharedUiBarrelPlugin(): Plugin {
  return {
    name: 'appendo-shared-ui-barrel',
    transform(code, id) {
      return isSharedUiBarrel(id) ? { code, map: null, moduleSideEffects: false } : null;
    },
  };
}
