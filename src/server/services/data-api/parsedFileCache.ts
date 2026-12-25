import fs from 'fs';

type Entry<T> = { signature: string; value: T | null };

/**
 * Keeps parsed JSON files in memory and reads one again only when the file itself changed (issue #326).
 * The signature comes from the file, not from an event, so a write by a package install or by another
 * process is seen on the next call.
 *
 * `get` returns the shared object: callers must not change it.
 */
export const createParsedFileCache = <T extends object>(read: (filePath: string) => T | null) => {
  const entries = new Map<string, Entry<T>>();

  return {
    get(filePath: string): T | null {
      const stat = fs.statSync(filePath, { bigint: true, throwIfNoEntry: false });
      if (!stat) {
        entries.delete(filePath);
        return null;
      }
      const signature = `${stat.mtimeNs}:${stat.ctimeNs}:${stat.size}:${stat.ino}`;
      const cached = entries.get(filePath);
      if (cached?.signature === signature) return cached.value;
      const value = read(filePath);
      entries.set(filePath, { signature, value });
      return value;
    },
    /** For the writer: the next `get` reads the file whatever its times say. */
    forget(filePath: string): void {
      entries.delete(filePath);
    },
  };
};
