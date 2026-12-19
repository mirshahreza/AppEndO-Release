/**
 * Regenerate companionTsx for every designer page draft under workspace/designer/drafts/.
 *
 *   npx tsx scripts/designer/regenerate-designer-companions.ts
 */
import fs from 'node:fs';
import path from 'node:path';

import { generateDesignerTsx } from '../../src/domain/component-designer/codegen';
import { normalizeBindingDefinitions } from '../../src/domain/component-designer/bindingRegistry';
import type { DesignerBindingDefinitions, DesignerDocument } from '../../src/domain/component-designer/types';

const DRAFTS_ROOT = path.join(process.cwd(), 'workspace', 'designer', 'drafts');

type DraftFile = {
  document?: DesignerDocument;
  bindingDefinitions?: DesignerBindingDefinitions | Record<string, unknown>;
  companionTsx?: string;
};

const collectDraftJsonPaths = (dir: string): string[] => {
  const paths: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      paths.push(...collectDraftJsonPaths(absolute));
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name.endsWith('.meta.json')) {
      continue;
    }
    paths.push(absolute);
  }
  return paths;
};

let updated = 0;
let skipped = 0;

for (const absolutePath of collectDraftJsonPaths(DRAFTS_ROOT)) {
  const raw = JSON.parse(fs.readFileSync(absolutePath, 'utf8')) as DraftFile;
  if (!raw.document?.nodes) {
    skipped += 1;
    continue;
  }
  const bindingDefinitions = normalizeBindingDefinitions(raw.bindingDefinitions ?? {});
  const tsx = generateDesignerTsx(raw.document, bindingDefinitions);
  if (raw.companionTsx === tsx) {
    continue;
  }
  raw.companionTsx = tsx;
  fs.writeFileSync(absolutePath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
  updated += 1;
  console.log('[updated]', path.relative(process.cwd(), absolutePath));
}

console.log(`Done. ${updated} draft companion(s) regenerated, ${skipped} skipped (no document).`);