/** What the open Designer does when the server's draft version differs from the one it loaded. */
export type OutsideDraftChangeAction = 'none' | 'reload' | 'warn';

/**
 * Same version: nothing changed outside. Newer version without local edits: reload the canvas.
 * Newer version with local edits: only warn — Save sends the loaded version, the server rejects it
 * as stale, and the Designer reloads instead of overwriting the outside change.
 */
export function decideOutsideDraftChange(input: {
  loadedDraftVersion: number;
  latestDraftVersion: number;
  hasLocalChanges: boolean;
}): OutsideDraftChangeAction {
  if (input.latestDraftVersion === input.loadedDraftVersion) return 'none';
  return input.hasLocalChanges ? 'warn' : 'reload';
}
