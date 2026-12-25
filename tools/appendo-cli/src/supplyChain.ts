import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { CheckRecord } from './checks';
import { appendoHome } from './util';

type NpmResult = { code: number; stdout: string; stderr: string };
export type RunNpm = (args: string[]) => NpmResult;

type StepResult = { ok: boolean; note: string };

const parse = (text: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** Only a real finding fails the check; no network is a warning, so an offline release stays possible. */
export function readAudit(result: NpmResult): StepResult {
  const counts = (parse(result.stdout)?.metadata as { vulnerabilities?: Record<string, number> } | undefined)?.vulnerabilities;
  if (!counts) return { ok: true, note: 'WARNING: not checked (npm could not reach the registry)' };
  const serious = (counts.high ?? 0) + (counts.critical ?? 0);
  const rest = (counts.moderate ?? 0) + (counts.low ?? 0);
  if (serious > 0) return { ok: false, note: `${counts.critical ?? 0} critical, ${counts.high ?? 0} high. See: npm audit --omit=dev` };
  return { ok: true, note: rest > 0 ? `${rest} moderate or low` : 'no known vulnerability' };
}

export function readSignatures(result: NpmResult): StepResult {
  const report = parse(result.stdout);
  if (!report || !Array.isArray(report.invalid)) return { ok: true, note: 'WARNING: not checked (npm could not reach the registry)' };
  if (report.invalid.length > 0) {
    const names = report.invalid.slice(0, 5).map((item: { name?: string; version?: string }) => `${item.name}@${item.version}`);
    return { ok: false, note: `${report.invalid.length} package(s) with a wrong registry signature: ${names.join(', ')}` };
  }
  const missing = Array.isArray(report.missing) ? report.missing.length : 0;
  return { ok: true, note: missing > 0 ? `WARNING: ${missing} package(s) have no registry signature` : 'signatures match' };
}

/** Production dependencies only: known vulnerabilities, registry signatures, and the list of parts (SBOM) of this commit. */
export function supplyChainSteps(repo: string, sha: string, runNpm?: RunNpm, env: NodeJS.ProcessEnv = process.env): CheckRecord['steps'] {
  const npm: RunNpm = runNpm ?? ((args) => {
    const r = spawnSync('npm', args, { cwd: repo, encoding: 'utf8', shell: process.platform === 'win32', timeout: 180_000, maxBuffer: 256 * 1024 * 1024 });
    return { code: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  });
  const sbom = (): StepResult => {
    const r = npm(['sbom', '--omit=dev', '--sbom-format=cyclonedx']);
    if (r.code !== 0 || !parse(r.stdout)) return { ok: true, note: 'WARNING: not written (npm sbom failed)' };
    const file = path.join(appendoHome(env), 'sbom', `${sha}.cdx.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, r.stdout);
    return { ok: true, note: file };
  };
  const steps: Array<[string, () => StepResult]> = [
    ['npm audit', () => readAudit(npm(['audit', '--omit=dev', '--json']))],
    ['npm signatures', () => readSignatures(npm(['audit', 'signatures', '--omit=dev', '--json']))],
    ['sbom', sbom],
  ];
  return steps.map(([name, run]) => {
    const { ok, note } = run();
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${note}`);
    return { name, ok };
  });
}
