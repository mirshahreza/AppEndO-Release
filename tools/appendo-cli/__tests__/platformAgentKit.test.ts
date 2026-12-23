import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertPlatformPackageClean, stagePlatformAgentKit } from '../src/publishPlatform';
import { applyPointerLine, INSTALLED_KIT_FILE, syncAgentKit } from '../../platform-package/bin/agent-kit.mjs';

const repoRoot = path.resolve(__dirname, '../../..');
const SKILL = '.claude/skills/appendo-ui/SKILL.md';
const HEADER = '<!-- Generated: do not edit; comes from @appendo/platform 1.0.0 (agent kit). -->\n';

const write = (root: string, relative: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), text);
};
const read = (root: string, relative: string): string => fs.readFileSync(path.join(root, relative), 'utf8');

describe('agent kit in the platform tarball (#116 step 5b-2)', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-agent-kit-'));
  // Inside the repo, so the staged bin finds esbuild and typescript as it does in a package's node_modules.
  const stage = fs.mkdtempSync(path.join(repoRoot, 'tools/platform-package/.stage-'));
  const bin = path.join(stage, 'bin/appendo-platform.mjs');
  const run = (command: string, dir: string) =>
    spawnSync(process.execPath, [bin, command, '--package', dir], { encoding: 'utf8' });

  beforeAll(async () => {
    await stagePlatformAgentKit(repoRoot, stage, '1.2.3');
    for (const name of ['appendo-platform.mjs', 'platform-update.mjs', 'agent-kit.mjs']) {
      fs.copyFileSync(path.join(repoRoot, 'tools/platform-package/bin', name), path.join(stage, 'bin', name));
    }
  }, 60_000);
  afterAll(() => {
    fs.rmSync(temp, { recursive: true, force: true });
    fs.rmSync(stage, { recursive: true, force: true });
  });

  const page = (name: string, body: string): string => {
    const dir = path.join(temp, name);
    write(dir, 'appendo.package.json', JSON.stringify({
      id: 'demo', name: 'Demo', version: '1.0.0', requiredAppVersion: '>=0.0.1',
      uiPages: [{ pageKey: 'demo-page', entry: 'ui/Page.tsx', route: 'demo' }],
    }));
    write(dir, 'ui/Page.tsx', body);
    return dir;
  };

  it('passes the leak check and syncs the staged kit into a package', () => {
    expect(() => assertPlatformPackageClean(stage)).not.toThrow();
    const dir = path.join(temp, 'fresh');
    fs.mkdirSync(dir);
    const result = run('sync-agent-kit', dir);
    expect(result.status, result.stderr).toBe(0);
    expect(read(dir, SKILL)).toContain('comes from @appendo/platform 1.2.3');
    expect(fs.existsSync(path.join(dir, 'docs/standards/ui-design-system.md'))).toBe(true);
    expect(read(dir, 'AGENTS.md')).toContain(SKILL);
    expect(read(dir, 'CLAUDE.md')).toContain('@AGENTS.md');
    expect(JSON.parse(read(dir, INSTALLED_KIT_FILE)).platformVersion).toBe('1.2.3');
  });

  it('ui-check accepts a clean page; ui-check and pack refuse a P0 finding', () => {
    const clean = run('ui-check', page('clean', 'export default function Page() { return <div className="p-4" />; }\n'));
    expect(clean.status, clean.stderr).toBe(0);
    expect(clean.stdout).toContain('no P0 rule broken');

    const bad = page('bad', 'export default function Page() { return <input placeholder="Name" />; }\n');
    for (const command of ['ui-check', 'pack']) {
      const refused = run(command, bad);
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain('raw-form-control');
      expect(refused.stderr).toContain('hardcoded-text');
    }
    expect(fs.existsSync(path.join(bad, 'dist'))).toBe(false);
  }, 60_000);

  it('keeps the package’s own files and removes only kit files that left the kit', () => {
    const kit = path.join(temp, 'kit');
    const dir = path.join(temp, 'package');
    const manifest = (files: string[]) =>
      write(kit, 'kit.json', JSON.stringify({ kind: 'appendo-agent-kit', platformVersion: '1.0.0', files: [...files, 'AGENTS.pointer.md'] }));
    write(kit, 'AGENTS.pointer.md', `${HEADER}\n- **UI**: load \`${SKILL}\`.\n`);
    for (const file of [SKILL, 'docs/standards/a.md', 'docs/standards/b.md', 'docs/standards/own.md']) write(kit, file, `${HEADER}kit\n`);
    write(dir, 'docs/standards/own.md', 'written by the package\n');

    manifest([SKILL, 'docs/standards/a.md', 'docs/standards/b.md', 'docs/standards/own.md']);
    expect(syncAgentKit(dir, kit).kept).toEqual(['docs/standards/own.md']);
    expect(read(dir, 'docs/standards/own.md')).toBe('written by the package\n');

    write(dir, 'docs/standards/b.md', 'taken over by the package\n');
    manifest([SKILL]);
    expect(syncAgentKit(dir, kit).removed).toEqual(['docs/standards/a.md']);
    expect(fs.existsSync(path.join(dir, 'docs/standards/a.md'))).toBe(false);
    expect(read(dir, 'docs/standards/b.md')).toBe('taken over by the package\n');
    expect(read(dir, 'docs/standards/own.md')).toBe('written by the package\n');
  });

  it('refuses a kit path outside the package', () => {
    const kit = path.join(temp, 'evil');
    write(kit, 'kit.json', JSON.stringify({ platformVersion: '1.0.0', files: ['../out.md'] }));
    expect(() => syncAgentKit(path.join(temp, 'package'), kit)).toThrow(/leaves the package/);
  });

  it('keeps one pointer line, the other lines and the line endings', () => {
    const pointer = `- **UI**: new \`${SKILL}\``;
    const once = applyPointerLine('# Notes\r\n\r\n- own line\r\n', pointer);
    expect(once).toBe(`# Notes\r\n\r\n- own line\r\n\r\n${pointer}\r\n`);
    expect(applyPointerLine(once, pointer)).toBe(once);
    expect(applyPointerLine(`a\n- **UI**: old \`${SKILL}\`\nb\n`, pointer)).toBe(`a\n${pointer}\nb\n`);
  });
});
