import fs from 'node:fs';
import path from 'node:path';

/**
 * A package CLI run with the current Node binary and the package's own JS entry point.
 *
 * EndO never runs `node_modules/.bin/*.cmd` shims or `npm.cmd`: on Windows, Node refuses to
 * `execFile` a `.cmd`/`.bat` without a shell (`spawn EINVAL`, CVE-2024-27980), and EndO tools
 * never use a shell. Resolving the `bin` entry from the package's own package.json works the same
 * on every platform.
 */
export type NodePackageBinCommand = { file: string; args: string[] };

export const resolveNodePackageBin = (
  dir: string,
  packageName: string,
  binName: string = packageName,
): NodePackageBinCommand | null => {
  const packageDir = path.join(dir, 'node_modules', ...packageName.split('/'));
  const packageJsonPath = path.join(packageDir, 'package.json');
  if (!fs.existsSync(packageJsonPath)) return null;
  let bin: unknown;
  try {
    bin = (JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as { bin?: unknown }).bin;
  } catch {
    return null;
  }
  const relative = typeof bin === 'string'
    ? bin
    : bin && typeof bin === 'object'
      ? (bin as Record<string, unknown>)[binName]
      : undefined;
  if (typeof relative !== 'string' || !relative.trim()) return null;
  const entry = path.resolve(packageDir, relative);
  if (!fs.existsSync(entry)) return null;
  return { file: process.execPath, args: [entry] };
};
