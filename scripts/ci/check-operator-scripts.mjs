import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const names = Object.keys(pkg.scripts).filter((name) =>
  name.startsWith('vertical:etl:') || name.includes(':rollback') || name.startsWith('vertical:phase')
).sort();
const allow = new Set(
  fs.readFileSync('scripts/ci/operator-script-allowlist.txt', 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean),
);
const extra = names.filter((name) => !allow.has(name));
if (extra.length > 0) {
  console.error('New operator scripts need an allowlist review or a numbered change:');
  for (const name of extra) console.error(`- ${name}`);
  process.exit(1);
}
console.log(`Operator scripts match the allowlist (${names.length}).`);
