import fs from 'node:fs';
import path from 'node:path';

const isFile = (candidate: string): boolean => {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
};

/**
 * The full path of a program: a full path as it is, or a bare name found on PATH. A relative path is
 * refused, because it depends on the folder the server runs in. Links are kept, since programs such
 * as npx look at the name they were started with.
 */
export const resolveStdioCommandPath = (command: string, env: NodeJS.ProcessEnv = process.env): string | null => {
  const wanted = command.trim();
  if (!wanted) return null;
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', '.com'] : [''];
  const withExtension = (base: string): string | null => {
    if (process.platform === 'win32' && path.extname(base) && isFile(base)) return path.normalize(base);
    return extensions.map((extension) => `${base}${extension}`).find(isFile) ?? null;
  };
  if (path.isAbsolute(wanted)) return withExtension(path.normalize(wanted));
  if (/[/\\]/.test(wanted)) return null;
  const searchPath = env.PATH ?? env.Path ?? '';
  for (const folder of searchPath.split(path.delimiter)) {
    if (!path.isAbsolute(folder)) continue;
    const found = withExtension(path.join(folder, wanted));
    if (found) return found;
  }
  return null;
};
