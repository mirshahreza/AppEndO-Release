import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INVENTORY_DOC, collectDdlSites, renderInventory } from '../schemaDdlInventory';

describe('schema DDL inventory', () => {
  it('matches the code (regenerate: npx tsx scripts/ci/schemaDdlInventory.ts --write)', () => {
    const committed = fs.readFileSync(INVENTORY_DOC, 'utf8');
    expect(committed).toBe(renderInventory());
  });

  it('finds the known boot-time Sequelize sync callers', () => {
    const syncFiles = collectDdlSites()
      .filter((site) => site.where === 'app' && site.kinds.includes('sequelize-sync'))
      .map((site) => site.file);
    expect(syncFiles).toContain('src/server/domain/record-events/recordEventSequelizeModels.ts');
    expect(syncFiles).toContain('src/server/domain/direct-messages/directMessageSequelizeModels.ts');
  });
});
