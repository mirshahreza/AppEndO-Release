import { execSync } from 'node:child_process';
import fs from 'node:fs';

const prefix = process.argv[2];
if (!prefix) {
  console.error('usage: git-rm-glob.mjs <git-ls-files-prefix>');
  process.exit(1);
}
const files = execSync(`git ls-files ${prefix}`, { encoding: 'utf8' })
  .trim()
  .split(/\r?\n/)
  .filter(Boolean);
for (const f of files) {
  try {
    fs.rmSync(f, { force: true, recursive: true });
  } catch {
    // ignore
  }
  execSync(`git rm -f -- "${f.replace(/"/g, '')}"`, { stdio: 'ignore' });
}
console.log('git rm', files.length, 'under', prefix);