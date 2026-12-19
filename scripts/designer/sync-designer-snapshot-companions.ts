/**
 * Regenerate companionTsx inside published designer snapshots (latest.json + numeric revisions).
 *
 *   npx tsx scripts/designer/sync-designer-snapshot-companions.ts
 */
import fs from 'node:fs';
import path from 'node:path';

import { generateDesignerTsx } from '../../src/domain/component-designer/codegen';
import { normalizeBindingDefinitions } from '../../src/domain/component-designer/bindingRegistry';
import type { DesignerBindingDefinitions, DesignerDocument } from '../../src/domain/component-designer/types';

const SNAPSHOTS_ROOT = path.join(process.cwd(), 'workspace', 'designer', 'snapshots');

type SnapshotFile = {
  document?: DesignerDocument;
  bindingDefinitions?: DesignerBindingDefinitions | Record<string, unknown>;
  companionTsx?: string;
};

const isSnapshotJson = (fileName: string): boolean =>
  fileName === 'latest.json' || /^\d+\.json$/.test(fileName);

let updated = 0;
let skipped = 0;

for (const category of fs.readdirSync(SNAPSHOTS_ROOT, { withFileTypes: true }).filter((e) => e.isDirectory())) {
  const categoryPath = path.join(SNAPSHOTS_ROOT, category.name);
  for (const draftDir of fs.readdirSync(categoryPath, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    const draftPath = path.join(categoryPath, draftDir.name);
    for (const fileName of fs.readdirSync(draftPath)) {
      if (!isSnapshotJson(fileName)) {
        continue;
      }
      const absolutePath = path.join(draftPath, fileName);
      const raw = JSON.parse(fs.readFileSync(absolutePath, 'utf8')) as SnapshotFile;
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
  }
}

console.log(`Done. ${updated} snapshot companion(s) regenerated, ${skipped} skipped.`);