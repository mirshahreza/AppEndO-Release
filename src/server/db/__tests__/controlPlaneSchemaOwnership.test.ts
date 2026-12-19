import fs from 'fs';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';

import {
  CONTROL_PLANE_EXTERNALLY_MANAGED_TABLE_NAMES,
  CONTROL_PLANE_PACKAGE_TABLE_PREFIXES,
} from '../../../config/controlPlaneSchemaOwnership';
import { createControlPlaneSequelize } from '../controlPlaneSequelize';
import { listControlPlaneModelTableNames } from '../controlPlaneTableModels';

describe('controlPlaneSchemaOwnership', () => {
  const sequelize = createControlPlaneSequelize({ provider: 'sqlite', url: 'file::memory:' });
  const modelTables = listControlPlaneModelTableNames(sequelize);
  const externallyManaged = new Set<string>(CONTROL_PLANE_EXTERNALLY_MANAGED_TABLE_NAMES);

  afterAll(async () => {
    await sequelize.close();
  });

  it('keeps package prefixes out of the control plane', () => {
    for (const prefix of CONTROL_PLANE_PACKAGE_TABLE_PREFIXES) {
      expect([...modelTables].some((name) => name.startsWith(prefix))).toBe(false);
    }
  });

  it('lists Sequelize feature tables outside the model registry', () => {
    for (const name of CONTROL_PLANE_EXTERNALLY_MANAGED_TABLE_NAMES) {
      expect(modelTables.has(name)).toBe(false);
    }
    expect(externallyManaged.has('base_record_events')).toBe(true);
    expect(modelTables.has('base_logs_app')).toBe(true);
  });

  it('lists every Sequelize tableName under src/server/domain in one of the two lists', () => {
    const domainRoot = path.join(process.cwd(), 'src/server/domain');
    const tableNames = new Set<string>();
    const visit = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '__tests__') continue;
          visit(full);
          continue;
        }
        if (!entry.name.endsWith('.ts')) continue;
        const source = fs.readFileSync(full, 'utf8');
        for (const match of source.matchAll(/tableName:\s*'((?:base_)[a-z0-9_]+)'/g)) {
          tableNames.add(match[1] ?? '');
        }
      }
    };
    visit(domainRoot);
    const missing = [...tableNames].filter((name) => (
      name.startsWith('base_') && !modelTables.has(name) && !externallyManaged.has(name)
    ));
    expect(missing).toEqual([]);
    expect(tableNames.has('base_record_events')).toBe(true);
  });
});
