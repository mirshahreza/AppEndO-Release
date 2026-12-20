import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AGENT_KIT_POINTER_LINE,
  buildAgentKit,
  collectAgentKitFiles,
  generatedHeader,
  markdownLinkTargets,
  withGeneratedHeader,
} from '../agentKit';

const repoRoot = path.resolve(__dirname, '../../..');

describe('agent kit (#116 step 5b)', () => {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'agent-kit-'));
  afterAll(() => rmSync(tempRoot, { recursive: true, force: true }));

  const write = (root: string, relative: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    writeFileSync(path.join(root, relative), text);
  };

  it('resolves relative Markdown links and skips URLs and anchors', () => {
    expect(markdownLinkTargets('.claude/skills/appendo-ui/modes/build.md', [
      '[a](../../../../docs/standards/ui-core.md#forms)',
      '[b](https://example.com/x.md)',
      '[c](#local)',
      '[d](../LESSONS.md)',
    ].join(' '))).toEqual(['docs/standards/ui-core.md', '.claude/skills/appendo-ui/LESSONS.md']);
  });

  it('puts the header after front matter, else on top', () => {
    expect(withGeneratedHeader('---\nname: x\n---\n# Title\n', '1.2.3'))
      .toBe(`---\nname: x\n---\n${generatedHeader('1.2.3')}\n# Title\n`);
    expect(withGeneratedHeader('# Title\n', '1.2.3')).toBe(`${generatedHeader('1.2.3')}\n\n# Title\n`);
  });

  it('takes the skill and the shards it links to, one level, without the rollout tracker', () => {
    const fake = path.join(tempRoot, 'repo');
    write(fake, '.claude/skills/appendo-ui/SKILL.md', '---\nname: appendo-ui\n---\n[s](../../../docs/standards/ui-core.md) [m](modes/build.md)\n');
    write(fake, '.claude/skills/appendo-ui/modes/build.md', '[t](../../../../docs/standards/ui-toolbar.md) [x](../../../../docs/standards/missing.md)\n');
    write(fake, '.claude/skills/appendo-ui/responsive-rollout.md', '[o](../../../docs/standards/other.md)\n');
    write(fake, 'docs/standards/ui-core.md', '[deep](olap.md)\n');
    write(fake, 'docs/standards/ui-toolbar.md', '# Toolbar\n');
    write(fake, 'docs/standards/olap.md', '# Not UI\n');
    write(fake, 'docs/standards/other.md', '# Other\n');

    expect(collectAgentKitFiles(fake)).toEqual([
      '.claude/skills/appendo-ui/SKILL.md',
      '.claude/skills/appendo-ui/modes/build.md',
      'docs/standards/ui-core.md',
      'docs/standards/ui-toolbar.md',
    ]);

    const outDir = path.join(tempRoot, 'kit');
    const manifest = buildAgentKit({ repoRoot: fake, outDir, version: '9.9.9' });
    expect(manifest).toEqual({
      kind: 'appendo-agent-kit',
      platformVersion: '9.9.9',
      files: [
        '.claude/skills/appendo-ui/SKILL.md',
        '.claude/skills/appendo-ui/modes/build.md',
        'AGENTS.pointer.md',
        'docs/standards/ui-core.md',
        'docs/standards/ui-toolbar.md',
      ],
    });
    expect(JSON.parse(readFileSync(path.join(outDir, 'kit.json'), 'utf8'))).toEqual(manifest);
    expect(readFileSync(path.join(outDir, '.claude/skills/appendo-ui/SKILL.md'), 'utf8'))
      .toMatch(/^---\nname: appendo-ui\n---\n<!-- Generated: do not edit; comes from @appendo\/platform 9\.9\.9/);
    expect(readFileSync(path.join(outDir, 'AGENTS.pointer.md'), 'utf8')).toContain(AGENT_KIT_POINTER_LINE);
    expect(existsSync(path.join(outDir, 'docs/standards/olap.md'))).toBe(false);
  });

  it('carries the real skill, the style spec with its rubric, and every shard the skill names', () => {
    const files = collectAgentKitFiles(repoRoot);
    expect(files).toContain('.claude/skills/appendo-ui/SKILL.md');
    expect(files).toContain('docs/standards/ui-design-system.md');
    expect(files).toContain('docs/standards/ui-toolbar.md');
    expect(files).not.toContain('.claude/skills/appendo-ui/responsive-rollout.md');
    expect(readFileSync(path.join(repoRoot, 'docs/standards/ui-design-system.md'), 'utf8')).toMatch(/## 11\. Touchstone rubric/);
  });
});
