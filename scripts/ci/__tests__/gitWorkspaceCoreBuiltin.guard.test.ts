import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

describe('Git workspace optional package — not core builtin', () => {
  it('does not statically import git.routes from bootstrap', () => {
    const bootstrap = readRepoFile('src/server/bootstrapFullRuntime.ts');
    expect(bootstrap).not.toMatch(/from\s+['"]\.\/routes\/git\.routes['"]/);
    expect(bootstrap).toContain('mountGitWorkspaceRoutesIfInstalled');
  });

  it('does not register core:Git in studio shell resolvers or preload map', () => {
    const resolvers = readRepoFile('src/app/platform/resolvers.ts');
    const preload = readRepoFile('src/app/routes/studioPageChunkPreload.ts');
    const lazyPages = readRepoFile('src/app/routes/lazyPages.tsx');
    for (const source of [resolvers, preload, lazyPages]) {
      expect(source).not.toContain("'core:Git'");
      expect(source).not.toContain('features/git/GitPage');
    }
  });

  it('routes AI GitHub issue writes through platform-git, not git workspace services', () => {
    const changeSet = readRepoFile('src/server/services/ai/changeSet.service.ts');
    expect(changeSet).toContain('../platform-git/githubIssues');
    expect(changeSet).not.toContain('../git/githubIssues');
  });

  it('keeps platform-git free of git workspace package imports', () => {
    const dir = path.join(ROOT, 'src/server/services/platform-git');
    const files = fs.readdirSync(dir, { recursive: true }) as string[];
    for (const file of files) {
      if (!String(file).endsWith('.ts')) continue;
      const source = fs.readFileSync(path.join(dir, String(file)), 'utf8');
      expect(source).not.toContain('@git-workspace');
    }
  });
});