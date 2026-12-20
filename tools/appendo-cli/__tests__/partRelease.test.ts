import { describe, expect, it } from 'vitest';
import { partReleaseCommand, planPartRelease, releaseTagFor } from '../src/commands/partRelease';

describe('part release dry run', () => {
  it('tags a three-part version and rejects anything else', () => {
    expect(releaseTagFor('1.4.2')).toBe('v1.4.2');
    expect(() => releaseTagFor('1.4')).toThrow(/three parts/);
  });

  it('leaves package releases to their own repositories', () => {
    expect(() => planPartRelease(process.cwd(), 'hawiety' as never)).toThrow(/own repositories/);
  });

  it('plans a platform release without package zip checks', () => {
    const plan = planPartRelease(process.cwd(), 'platform');
    expect(plan.checks[0]).toBe('npm run ci:local');
    expect(plan.checks.some((check) => check.includes('export-public'))).toBe(true);
    expect(plan.tag.startsWith('v')).toBe(true);
  });

  it('refuses to publish and runs only the selected checks', () => {
    expect(() => partReleaseCommand({ positional: ['platform'], flags: { publish: true } })).toThrow(/not approved/);
    const ran: string[] = [];
    const lines: string[] = [];
    const code = partReleaseCommand(
      { positional: ['platform'], flags: { 'run-checks': true } },
      { repoRoot: process.cwd(), log: (line) => lines.push(line), runCheck: (command) => ran.push(command) },
    );
    expect(code).toBe(0);
    expect(lines.join('\n')).toContain('not created');
    expect(ran).toEqual(planPartRelease(process.cwd(), 'platform').checks);
  });
});
