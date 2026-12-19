import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { releaseCutRepoRoot } from './versionManifest';

const CONVENTIONAL_PREFIX = /^(feat|fix|perf|refactor|docs|chore|test|build|ci)(\([^)]+\))?!?:\s*/i;

function gitLogLines(repoRoot: string, range: string): string[] {
  const child = spawnSync(
    'git',
    [
      'log',
      range,
      '--merges',
      '--first-parent',
      '--pretty=format:%s',
    ],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
  if (child.status !== 0) {
    return [];
  }
  return (child.stdout ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function gitLogPlainCommits(repoRoot: string, range: string): string[] {
  const child = spawnSync(
    'git',
    [
      'log',
      range,
      '--no-merges',
      '--pretty=format:%s',
    ],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
  if (child.status !== 0) {
    return [];
  }
  return (child.stdout ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('chore(release):'));
}

function previousReleaseTag(repoRoot: string): string | null {
  const child = spawnSync(
    'git',
    ['describe', '--tags', '--match', 'release/v*', '--abbrev=0'],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  if (child.status === 0 && child.stdout?.trim()) {
    return child.stdout.trim();
  }
  const listed = spawnSync(
    'git',
    ['tag', '--list', 'release/v*', '--sort=-v:refname'],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  if (listed.status !== 0) return null;
  const tags = (listed.stdout ?? '').split('\n').map((t) => t.trim()).filter(Boolean);
  return tags[1] ?? tags[0] ?? null;
}

type Bucket = 'Added' | 'Changed' | 'Fixed';

function bucketForSubject(subject: string): Bucket {
  const lower = subject.toLowerCase();
  if (lower.startsWith('fix')) return 'Fixed';
  if (lower.startsWith('feat') || lower.startsWith('add')) return 'Added';
  return 'Changed';
}

function normalizeBullet(subject: string): string {
  const stripped = subject.replace(CONVENTIONAL_PREFIX, '').trim();
  if (!stripped) return subject.trim();
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

export function buildChangelogSectionBody(repoRoot: string, sinceTag: string | null, untilSha: string): string {
  const range = sinceTag ? `${sinceTag}..${untilSha}` : untilSha;
  const subjects = [...new Set([...gitLogLines(repoRoot, range), ...gitLogPlainCommits(repoRoot, range)])];
  const buckets: Record<Bucket, string[]> = { Added: [], Changed: [], Fixed: [] };
  for (const subject of subjects) {
    const bullet = normalizeBullet(subject);
    buckets[bucketForSubject(subject)].push(`- ${bullet}`);
  }
  const parts: string[] = [];
  for (const key of ['Added', 'Changed', 'Fixed'] as const) {
    if (buckets[key].length === 0) continue;
    parts.push(`### ${key}`, '', ...buckets[key], '');
  }
  if (parts.length === 0) {
    return '### Changed\n\n- Release cut (no merged subjects captured in range).\n';
  }
  return `${parts.join('\n').trim()}\n`;
}

export function prependChangelogSection(
  changelogPath: string,
  platformVersion: string,
  body: string,
  releaseDate = new Date().toISOString().slice(0, 10),
): void {
  const header = `## [${platformVersion}] - ${releaseDate}`;
  const existing = fs.existsSync(changelogPath) ? fs.readFileSync(changelogPath, 'utf8') : '# Changelog\n\n';
  if (existing.includes(`## [${platformVersion}]`)) {
    return;
  }
  const insertAt = existing.indexOf('\n## ');
  const prefix = insertAt === -1 ? `${existing.trim()}\n\n` : `${existing.slice(0, insertAt + 1)}\n`;
  const suffix = insertAt === -1 ? '' : existing.slice(insertAt + 1);
  const next = `${prefix}${header}\n\n${body}\n${suffix}`;
  fs.writeFileSync(changelogPath, next, 'utf8');
}

export function updateChangelogForReleaseCut(repoRoot: string, platformVersion: string, commitSha: string): void {
  const changelogPath = path.join(repoRoot, 'CHANGELOG.md');
  const sinceTag = previousReleaseTag(repoRoot);
  const body = buildChangelogSectionBody(repoRoot, sinceTag, commitSha);
  prependChangelogSection(changelogPath, platformVersion, body);
}