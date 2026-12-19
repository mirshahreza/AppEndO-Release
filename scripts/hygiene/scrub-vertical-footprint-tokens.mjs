/**
 * Mechanical token scrub for tracked text (legacy vertical tokens → neutral platform ids).
 * Run after purge-vertical-package-footprint.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  tokenLegacyOptionalProductFaLabel,
  tokenLegacyOptionalProductStem,
  tokenLegacyOptionalShortStem,
  tokenLegacyPrivateProductFaLabel,
  tokenLegacyPrivateProductStem,
  tokenVpkgLegacyStem,
} from './verticalFootprintTokens.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const SKIP_RE =
  /(?:^|[\\/])node_modules(?:[\\/]|$)|\.git(?:[\\/]|$)|dist(?:[\\/]|$)|package-lock\.json$|yarn\.lock$|pnpm-lock\.yaml$/;

const ALLOWLIST = new Set([
  'scripts/hygiene/verticalFootprintTokens.mjs',
  'scripts/hygiene/no-private-vertical-keywords.mjs',
  'scripts/hygiene/purge-vertical-package-footprint.mjs',
  'scripts/hygiene/scrub-vertical-footprint-tokens.mjs',
]);

const TEXT_EXT = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.mdc',
  '.css',
  '.html',
  '.sql',
  '.txt',
  '.yml',
  '.yaml',
  '.sh',
]);

function scrub(text) {
  const h = tokenVpkgLegacyStem();
  const privateProduct = tokenLegacyPrivateProductStem();
  const optionalProduct = tokenLegacyOptionalProductStem();
  const optionalShort = tokenLegacyOptionalShortStem();
  const privateProductFa = tokenLegacyPrivateProductFaLabel();
  const optionalProductFa = tokenLegacyOptionalProductFaLabel();
  const H = h.toUpperCase();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hCap = h.charAt(0).toUpperCase() + h.slice(1);
  let out = text
    .replace(new RegExp(esc(privateProduct.toUpperCase()), 'g'), 'VERTICAL_PRODUCT')
    .replace(new RegExp(esc(privateProduct), 'g'), 'VerticalProduct')
    .replace(new RegExp(esc(privateProduct.toLowerCase()), 'g'), 'verticalProduct')
    .replace(/VERTICAL_PRODUCT_PRODUCT/g, 'VERTICAL_PRODUCT')
    .replace(new RegExp(`\\b${esc(H)}\\b`, 'g'), 'VERTICAL')
    .replace(new RegExp(esc(hCap), 'g'), 'Vertical')
    .replace(new RegExp(esc(h), 'g'), 'vertical')
    .replace(new RegExp(`\\b${esc(optionalProduct)}\\b`, 'gi'), 'optional-product')
    .replace(new RegExp(esc(privateProductFa), 'g'), 'محصول-خصوصی')
    .replace(new RegExp(esc(optionalProductFa), 'g'), 'محصول-خصوصی-۲')
    .replace(new RegExp(`/api/${esc(h)}/`, 'g'), '/api/vertical-product/')
    .replace(new RegExp(`\\b${esc(h)}_schema\\b`, 'g'), 'vertical_product_schema')
    .replace(new RegExp(`\\b${esc(h)}-phase\\b`, 'g'), 'vertical-phase')
    .replace(new RegExp(`\\b${esc(h)}-package\\b`, 'g'), 'vertical-package')
    .replace(new RegExp(`\\b${esc(h)}_`, 'g'), 'vertical_')
    .replace(new RegExp(`_${esc(h)}_`, 'g'), '_vertical_')
    .replace(new RegExp(`legacy_${esc(h)}_`, 'g'), 'legacy_vertical_')
    .replace(new RegExp(`\\b${esc(h)}-`, 'g'), 'vertical-')
    .replace(new RegExp(`\\b${H}_`, 'g'), 'VERTICAL_')
    .replace(new RegExp(`\\buse${esc(h.charAt(0).toUpperCase() + h.slice(1))}`, 'g'), 'useVertical')
    .replace(new RegExp(`\\b${esc(h.charAt(0).toUpperCase() + h.slice(1))}([A-Z])`, 'g'), 'Vertical$1')
    .replace(new RegExp(`\\b${esc(h)}([A-Z])`, 'g'), 'vertical$1')
    .replace(new RegExp(`draft-${esc(h)}`, 'gi'), 'draft-vertical')
    .replace(new RegExp(`\\b${esc(h)}\\b`, 'g'), 'vertical')
    .replace(/private-vertical-alt/g, 'optional-product')
    .replace(new RegExp(`\\b${esc(optionalShort)}\\b`, 'gi'), 'optional-product');
  return out;
}

const files = execSync('git ls-files -z', { cwd: repoRoot, encoding: 'buffer' })
  .toString('utf8')
  .split('\0')
  .filter(Boolean);

let changed = 0;
for (const rel of files) {
  const norm = rel.split(path.sep).join('/');
  if (SKIP_RE.test(norm) || ALLOWLIST.has(norm)) continue;
  const ext = path.extname(norm).toLowerCase();
  if (!TEXT_EXT.has(ext)) continue;
  const abs = path.join(repoRoot, rel);
  if (!fs.existsSync(abs)) continue;
  const before = fs.readFileSync(abs, 'utf8');
  const after = scrub(before);
  if (after !== before) {
    fs.writeFileSync(abs, after);
    changed += 1;
  }
}

console.log(`Scrubbed vertical footprint tokens in ${changed} file(s).`);