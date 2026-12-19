import fs from 'node:fs';
import path from 'node:path';
import { buildAssetsAttributionManifest } from '../src/shared/lib/assetsAttribution';
import { stableAssetsAttributionJson } from './assetsAttributionOutput';

const outputPath = path.resolve(process.cwd(), 'public', 'legal', 'assets-attribution.json');
const manifest = buildAssetsAttributionManifest();

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
const previous = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : null;
const next = stableAssetsAttributionJson(manifest, previous);
if (next === previous) {
  console.log(`${path.relative(process.cwd(), outputPath)} is up to date (${manifest.entries.length} entries)`);
} else {
  fs.writeFileSync(outputPath, next, 'utf8');
  console.log(`Wrote ${path.relative(process.cwd(), outputPath)} (${manifest.entries.length} entries)`);
}