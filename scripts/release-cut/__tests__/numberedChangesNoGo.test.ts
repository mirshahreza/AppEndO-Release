import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * The deploy runner (appendo-db) sends each numbered change / seed as one batch. A \`GO\` line is a client
 * batch separator, not T-SQL, so the server fails with "Incorrect syntax near 'GO'" (private-vertical 0.0.55, #688 change 0014).
 */
describe('numbered changes and seeds have no GO batch separators', () => {
  for (const dir of ['changes', 'seeds']) {
    it(dir + '/*.sql', () => {
      const abs = path.join(repoRoot, dir);
      if (!fs.existsSync(abs)) return;
      const offenders: string[] = [];
      for (const f of fs.readdirSync(abs).filter((n) => n.endsWith('.sql'))) {
        fs.readFileSync(path.join(abs, f), 'utf8').split(/\r?\n/).forEach((line, i) => {
          if (/^\s*GO\s*$/i.test(line)) offenders.push(dir + '/' + f + ':' + (i + 1));
        });
      }
      expect(offenders).toEqual([]);
    });
  }
});
