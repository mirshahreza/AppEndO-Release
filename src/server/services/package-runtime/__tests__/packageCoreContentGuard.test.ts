import { describe, expect, it } from 'vitest';
import type { EdgeApiOperation } from '../../../../shared/api/contracts/data-api';
import {
  isCoreContentModel,
  packageEdgeApiCoreViolation,
  packageEdgeModelCoreViolation,
  packageStudioMetaCoreViolation,
} from '../packageCoreContentGuard';

const op = (kind: EdgeApiOperation['kind']): EdgeApiOperation => ({
  id: `op_${kind}`,
  kind,
  method: kind === 'list' || kind === 'getOne' ? 'GET' : 'POST',
  pathPattern: '/',
  enabled: true,
} as EdgeApiOperation);

const core = { objectName: 'base_users' };
const pkg = { objectName: 'shop_pages' };

describe('packageCoreContentGuard (owner decision A3)', () => {
  it('treats base_* tables as core content', () => {
    expect(isCoreContentModel(core)).toBe(true);
    expect(isCoreContentModel({ objectName: 'BASE_Roles' })).toBe(true);
    expect(isCoreContentModel(pkg)).toBe(false);
    expect(isCoreContentModel(null)).toBe(false);
  });

  it('refuses replacing an existing core model, allows new or package models', () => {
    expect(packageEdgeModelCoreViolation({ id: 'em_users', objectName: 'base_users' }, core)).toMatch(/only read core content/);
    expect(packageEdgeModelCoreViolation({ id: 'em_new', objectName: 'base_users' }, null)).toBeNull();
    expect(packageEdgeModelCoreViolation({ id: 'em_shop', objectName: 'shop_pages' }, pkg)).toBeNull();
  });

  it('allows read-only APIs on core tables and refuses writes or replacement', () => {
    expect(packageEdgeApiCoreViolation({ id: 'ea_r', operations: [op('list'), op('getOne')] }, core, null)).toBeNull();
    expect(packageEdgeApiCoreViolation({ id: 'ea_w', operations: [op('list'), op('update')] }, core, null)).toMatch(/writes core table/);
    expect(packageEdgeApiCoreViolation({ id: 'ea_x', operations: [op('list')] }, core, core)).toMatch(/replace a core API/);
    expect(packageEdgeApiCoreViolation({ id: 'ea_shop', operations: [op('create')] }, pkg, pkg)).toBeNull();
  });

  it('refuses replacing core studio-meta only', () => {
    expect(packageStudioMetaCoreViolation('em_users', core, true)).toMatch(/core metadata/);
    expect(packageStudioMetaCoreViolation('em_users', core, false)).toBeNull();
    expect(packageStudioMetaCoreViolation('em_shop', pkg, true)).toBeNull();
  });
});
