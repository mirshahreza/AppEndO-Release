import fs from 'node:fs';

const pkgPath = new URL('../../package.json', import.meta.url);
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

function isVerticalScript(key, value) {
  if (/^(vertical|private-vertical|optional-product|optional-product):/i.test(key)) return true;
  if (/scripts\/(vertical|private-vertical|optional-product|optional-product)/i.test(value)) return true;
  if (/src\/(domain|server\/domain)\/(vertical|optional-product)\//i.test(value)) return true;
  return false;
}

let removed = 0;
for (const key of Object.keys(pkg.scripts)) {
  if (isVerticalScript(key, pkg.scripts[key])) {
    delete pkg.scripts[key];
    removed += 1;
  }
}

for (const field of ['test:ci:guards', 'test:ci', 'test:ci:security', 'test:ci:release']) {
  const line = pkg.scripts[field];
  if (typeof line !== 'string') continue;
  const parts = line.split(/\s+/).filter(Boolean).filter((p) => !/[\\/](vertical|optional-product|private-vertical|optional-product)[\\/\-]/i.test(p));
  pkg.scripts[field] = parts.join(' ');
}

fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
console.log('removed vertical npm scripts:', removed);