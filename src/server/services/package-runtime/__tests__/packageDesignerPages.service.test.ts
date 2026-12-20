import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  drafts: new Map<string, { id: string }>(),
  saved: [] as Array<Record<string, unknown>>,
  published: [] as string[],
  deleted: [] as string[],
  diff: { publishedVersion: null as number | null, nodesAdded: 0, nodesRemoved: 0, nodesChanged: 0, propsChanged: 0 },
}));

vi.mock('../../../domain/component-designer/draftIo', () => ({
  getDesignerDraft: (lookup: string) => state.drafts.get(lookup) ?? null,
}));
vi.mock('../../component-designer/draftCoordinator.service', () => ({
  saveDesignerDraft: (input: Record<string, unknown>) => {
    state.saved.push(input);
    return { id: (input.id as string | undefined) ?? `draft-${String(input.name)}` };
  },
  deleteDesignerDraft: (id: string) => {
    state.deleted.push(id);
    return true;
  },
}));
vi.mock('../../component-designer/publishCoordinator.service', () => ({
  getDesignerPublishDiff: () => state.diff,
}));
vi.mock('../../../domain/component-designer/publishIo', () => ({
  resolveNextDesignerPublishVersion: () => 1,
  writeDesignerVersionSnapshot: () => '',
  buildDesignerPublishEntry: (record: { id: string }) => ({ draftId: record.id }),
  upsertDesignerPublishEntry: (entry: { draftId: string }) => {
    state.published.push(entry.draftId);
  },
}));

import { installPackageDesignerPages, removePackageDesignerPages } from '../packageDesignerPages.service';

const doc = { document: { id: 'x', nodes: {} }, bindingDefinitions: { dataSources: {} }, id: 'draft-acme-orders' };

describe('capabilities.designer_pages (#111)', () => {
  beforeEach(() => {
    state.drafts.clear();
    state.saved.length = 0;
    state.published.length = 0;
    state.deleted.length = 0;
    state.diff = { publishedVersion: null, nodesAdded: 0, nodesRemoved: 0, nodesChanged: 0, propsChanged: 0 };
  });

  it('saves the draft under its folder and name, keeps its id, and publishes it', () => {
    const result = installPackageDesignerPages('acme', [{ path: 'general/acme-orders', entry: 'designer/general/acme-orders.json' }], () => doc);
    expect(result).toEqual({ ok: true, installed: [{ path: 'general/acme-orders', draftId: 'draft-acme-orders' }] });
    expect(state.saved[0]).toMatchObject({ id: 'draft-acme-orders', name: 'acme-orders', folder: 'general', actor: 'package:acme' });
    expect(state.published).toEqual(['draft-acme-orders']);
  });

  it('does not publish again when the published document is unchanged', () => {
    state.drafts.set('general/acme-orders', { id: 'draft-acme-orders' });
    state.diff = { publishedVersion: 3, nodesAdded: 0, nodesRemoved: 0, nodesChanged: 0, propsChanged: 0 };
    installPackageDesignerPages('acme', [{ path: 'general/acme-orders', entry: 'e.json' }], () => doc);
    expect(state.published).toEqual([]);
  });

  it('fails with the entry named when the ZIP has no document for it', () => {
    const result = installPackageDesignerPages('acme', [{ path: 'general/acme-orders', entry: 'missing.json' }], () => null);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.details[0]).toContain('missing.json');
  });

  it('removes the drafts it installed', () => {
    removePackageDesignerPages([{ path: 'general/acme-orders', draftId: 'draft-acme-orders' }]);
    expect(state.deleted).toEqual(['draft-acme-orders']);
  });
});
