/** `wait_ready` in appendo-server.sh, run for real with a stand-in curl: a late version is asked again, a wrong one is not. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findBash } from '../../../scripts/ci/run-bash.mjs';

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '..', 'server', 'appendo-server.sh'), 'utf8').replace(/\r\n/g, '\n');
const WAIT_READY = /^wait_ready\(\) \{[\s\S]*?^\}$/m.exec(SCRIPT)?.[0] ?? '';

/** `emptyAnswers`: how many times /api/about times out (curl exit 28) before it gives `version`. */
function run(emptyAnswers: number, version: string) {
  const script = `set -euo pipefail
SERVICE_MANAGER=systemd; STATE=.; HEALTH_WAIT_SECS=3; asked=0
log() { echo "$*"; }
sleep() { asked=$((asked + 1)); }
curl() {
  case "\${*: -1}" in
    */api/ready) echo '{"status":"ready"}' ;;
    */api/about) if (( asked < ${emptyAnswers} )); then return 28; fi; echo '{"version":"${version}"}' ;;
  esac
}
${WAIT_READY}
wait_ready 3000 1.2.3
echo switched`;
  const r = spawnSync(findBash(), ['-c', script], { encoding: 'utf8', env: { ...process.env, NODE_BIN: process.execPath } });
  return { status: r.status, out: r.stdout, tries: r.stdout.split('no version from /api/about').length - 1 };
}

describe('appendo-server.sh: version check of a new slot', () => {
  it('passes on the first answer', () => {
    expect(run(0, '1.2.3')).toMatchObject({ status: 0, tries: 0 });
  });
  it('asks again when a busy slot answers late', () => {
    const r = run(3, '1.2.3');
    expect(r).toMatchObject({ status: 0, tries: 3 });
    expect(r.out).toContain('switched');
  });
  it('fails after five tries without a version', () => {
    const r = run(99, '1.2.3');
    expect(r).toMatchObject({ status: 1, tries: 5 });
    expect(r.out).toContain("version on :3000 is '', expected '1.2.3'");
    expect(r.out).not.toContain('switched');
  });
  it('fails at once on a wrong version', () => {
    const r = run(0, '1.2.2');
    expect(r).toMatchObject({ status: 1, tries: 0 });
    expect(r.out).toContain("version on :3000 is '1.2.2', expected '1.2.3'");
  });
});
