import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (relativePath: string): string => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

describe('Git in the core', () => {
  it('ships no Git page or route: the Git tool lives in the Dev Tools package', () => {
    for (const file of ['src/app/platform/resolvers.ts', 'src/app/routes/studioPageChunkPreload.ts', 'src/app/routes/lazyPages.tsx']) {
      expect(read(file)).not.toMatch(/core:Git'|features\/git\//);
    }
    expect(read('src/server/bootstrapFullRuntime.ts')).not.toMatch(/git\.routes|\/api\/git/);
  });

  it('routes AI GitHub issue writes through platform-git', () => {
    expect(read('src/server/services/ai/changeSet.service.ts')).toContain('../platform-git/githubIssues');
  });
});
