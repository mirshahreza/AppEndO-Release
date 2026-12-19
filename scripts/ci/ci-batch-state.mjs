#!/usr/bin/env node
// Remembers the last main commit that passed `npm run ci:local:batch`.
//
// The batch run checks only what changed since that commit, and on a failure lists the commits in between
// (the PRs merged since the last green batch), so the culprit is one of a few PRs.
// The file is shared by every worktree on this machine (default: <parent of the repo>/.appendo-ci-batch.json,
// next to the ci:local lock). It is a local cache: losing it only makes the next batch run all six checks.
//
//   node scripts/ci/ci-batch-state.mjs get              prints the last green sha, or nothing
//   node scripts/ci/ci-batch-state.mjs record --sha <sha>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function defaultBatchStateFile(env = process.env) {
  if (env.APPENDO_CI_BATCH_STATE) return env.APPENDO_CI_BATCH_STATE;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  return path.join(path.dirname(root), '.appendo-ci-batch.json');
}

const SHA_RE = /^[0-9a-f]{40}$/;

export function readLastGreen(file = defaultBatchStateFile()) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return typeof data?.lastGreenSha === 'string' && SHA_RE.test(data.lastGreenSha) ? data.lastGreenSha : null;
  } catch {
    return null;
  }
}

export function recordGreen(file, sha, now = new Date()) {
  if (!SHA_RE.test(sha)) throw new Error(`not a full commit sha: ${sha}`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ lastGreenSha: sha, verifiedAt: now.toISOString() }, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

function main(argv) {
  const [command, ...rest] = argv;
  const file = defaultBatchStateFile();
  if (command === 'get') {
    const sha = readLastGreen(file);
    if (sha) console.log(sha);
    return 0;
  }
  if (command === 'record') {
    const index = rest.indexOf('--sha');
    const sha = index >= 0 ? rest[index + 1] : '';
    try {
      recordGreen(file, sha ?? '');
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 2;
    }
    console.log(`Recorded ${sha} as the last green batch (${file}).`);
    return 0;
  }
  console.error('usage: ci-batch-state.mjs get | record --sha <sha>');
  return 2;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exit(main(process.argv.slice(2)));
