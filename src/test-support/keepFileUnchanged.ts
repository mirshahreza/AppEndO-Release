import fs from 'node:fs';
import { afterAll, beforeAll } from 'vitest';

/**
 * Restores a tracked repo file after the suite. Prefer this for any path a test might touch.
 * Designer draft catalog writes go to gitignored `index.runtime.json` (not tracked `index.json`).
 */
export function keepFileUnchanged(filePath: string): void {
  let original: Buffer | null = null;
  beforeAll(() => {
    original = fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
  });
  afterAll(() => {
    if (original === null) {
      fs.rmSync(filePath, { force: true });
      return;
    }
    if (!fs.existsSync(filePath) || !fs.readFileSync(filePath).equals(original)) {
      fs.writeFileSync(filePath, original);
    }
  });
}
