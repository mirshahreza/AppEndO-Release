import { beforeAll, describe, expect, it } from 'vitest';
import type { OperationContract } from '../../../src/shared/api/contracts/api-catalog/types';
import {
  ADVICE_BREAKING,
  compareWithSnapshot,
  computeCurrentContracts,
  nextSnapshot,
  readContractSnapshot,
  snapshotDrift,
  type ContractSnapshot,
} from '../apiCatalogContracts';

/**
 * #31 Phase 2, decision 25 — stable operation ids: an existing id never takes a breaking change,
 * and an id disappears only on purpose. The contract rules themselves:
 * src/server/services/api-catalog/__tests__/operationContract.test.ts.
 */

let current: ContractSnapshot;
const committed = readContractSnapshot();

beforeAll(async () => {
  current = await computeCurrentContracts();
});

const contract = (overrides: Partial<OperationContract> = {}): OperationContract => ({
  id: 'core.items.create',
  routes: ['POST /api/items'],
  risk: 'write',
  fields: [{ name: 'title', type: 'string', required: true }],
  ...overrides,
});

describe('API catalog contracts: stable operation ids (#31 decision 25)', () => {
  it('no built-in operation id has a breaking change or disappeared (npx tsx scripts/ci/apiCatalogContracts.ts)', () => {
    expect(compareWithSnapshot(committed, current).map((problem) => `${problem.operationId} [${problem.kind}] ${problem.detail}`)).toEqual([]);
  });

  it('the snapshot holds every built-in operation as it is now (npx tsx scripts/ci/apiCatalogContracts.ts --write)', () => {
    expect(snapshotDrift(committed, current)).toEqual([]);
  });

  it('fails a breaking change and refuses to write it', () => {
    const snapshot = { 'core.items.create': contract() };
    const changed = { 'core.items.create': contract({ fields: [{ name: 'title', type: 'number', required: true }] }) };
    const problems = compareWithSnapshot(snapshot, changed);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ operationId: 'core.items.create', kind: 'breaking' });
    expect(problems[0]!.detail).toContain(ADVICE_BREAKING);
    expect(nextSnapshot(snapshot, changed, true).ok).toBe(false);
  });

  it('passes an additive change and a new id, and --write takes them in', () => {
    const snapshot = { 'core.items.create': contract() };
    const changed = {
      'core.items.create': contract({ fields: [{ name: 'note', type: 'string', required: false }, { name: 'title', type: 'string', required: true }] }),
      'core.items.list': contract({ id: 'core.items.list', routes: ['GET /api/items'], risk: 'read', fields: [] }),
    };
    expect(compareWithSnapshot(snapshot, changed)).toEqual([]);
    expect(snapshotDrift(snapshot, changed)).toEqual(['core.items.create', 'core.items.list']);
    const written = nextSnapshot(snapshot, changed, false);
    expect(written).toEqual({ ok: true, snapshot: changed });
  });

  it('a removed id fails, and is dropped only with --allow-removed', () => {
    const snapshot = { 'core.items.create': contract(), 'core.items.old': contract({ id: 'core.items.old' }) };
    const changed = { 'core.items.create': contract() };
    expect(compareWithSnapshot(snapshot, changed)).toEqual([expect.objectContaining({ operationId: 'core.items.old', kind: 'removed' })]);
    expect(nextSnapshot(snapshot, changed, false).ok).toBe(false);
    expect(nextSnapshot(snapshot, changed, true)).toEqual({ ok: true, snapshot: changed });
  });
});
