import fs from 'node:fs';

/**
 * #31 — removes a symlink or junction without touching its target. Throws if the path is still a
 * link afterwards, so the caller never deletes through it.
 *
 * EndO sandboxes and eval worktrees link the live `node_modules`. On Windows, `git worktree
 * remove --force` and a recursive `fs.rmSync` of such a worktree followed the junction and
 * deleted packages (and tracked files reached through nested junctions) from the live checkout.
 * Always drop the link first.
 */
export const removeDirectoryLink = (linkPath: string): void => {
  const isLink = () => {
    try {
      return fs.lstatSync(linkPath).isSymbolicLink();
    } catch {
      return false;
    }
  };
  if (!isLink()) return;
  try {
    fs.unlinkSync(linkPath);
  } catch {
    // Windows junctions: rmdir removes the link itself, never the target's contents.
    fs.rmdirSync(linkPath);
  }
  if (isLink()) {
    throw new Error(`Could not remove the link ${linkPath}; not deleting through it.`);
  }
};
