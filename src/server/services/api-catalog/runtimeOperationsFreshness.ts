/**
 * #31 — dirty flag for runtime operations (`runtimeOperations.ts`). Kept in its own module with no
 * imports, so the managed-function route registry can mark it without loading the API catalog.
 */
let dirty = true;

/** Called wherever managed functions change (and true at boot): the next catalog read rebuilds. */
export const markRuntimeOperationsDirty = (): void => {
  dirty = true;
};

/** Returns whether a rebuild was asked for, and clears the flag. */
export const takeRuntimeOperationsDirty = (): boolean => {
  const wasDirty = dirty;
  dirty = false;
  return wasDirty;
};
