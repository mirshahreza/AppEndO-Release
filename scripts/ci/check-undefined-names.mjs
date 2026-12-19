// Fails when tsc reports "Cannot find name" (TS2304 / TS2552) outside the allowlist.
// Such a name is not imported or declared, so a value use throws ReferenceError at
// runtime. The error-count baseline alone cannot catch this: a new missing name can
// replace a fixed type error and keep the count the same.
//
// Usage: node scripts/ci/check-undefined-names.mjs <tsc-output-file>
import fs from 'node:fs';

// Browser APIs missing from TypeScript's DOM lib; the code reads them from globalThis.
const ALLOWED_NAMES = new Set(['ImageCapture', 'SpeechRecognition']);

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/ci/check-undefined-names.mjs <tsc-output-file>');
  process.exit(2);
}
const lines = fs.readFileSync(file, 'utf8').split('\n');
const offending = lines.filter((line) => {
  const match = line.match(/error TS(?:2304|2552): Cannot find name '([^']+)'/);
  return match && !ALLOWED_NAMES.has(match[1]);
});
if (offending.length > 0) {
  console.error('tsc reports names that are not imported or declared (they throw at runtime):');
  for (const line of offending) console.error(`- ${line.trim()}`);
  process.exit(1);
}
console.log('No undefined names in tsc output.');
