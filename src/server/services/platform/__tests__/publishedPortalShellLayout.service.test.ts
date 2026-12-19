import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildDesignerComponentPath } from '../../../../shared/lib/designerComponentPath';
import { SHELL_DRAFT_FOLDER } from '../../../../shared/lib/designerShellEntry';
import { invalidatePublishedShellLayoutCache } from '../publishedPortalShellLayoutCache';

const listDesignerDrafts = vi.hoisted(() => vi.fn());
const getDesignerDraft = vi.hoisted(() => vi.fn());
const getDesignerDraftVersion = vi.hoisted(() => vi.fn());
const resolvePublishedDesignerDraftLookup = vi.hoisted(() => vi.fn());

vi.mock('../../../domain/component-designer/draftIo', async () => {
  const actual = await vi.importActual<typeof import('../../../domain/component-designer/draftIo')>(
    '../../../domain/component-designer/draftIo',
  );
  return {
    ...actual,
    listDesignerDrafts: () => listDesignerDrafts(),
    getDesignerDraft: (id: string, version?: number) => getDesignerDraft(id, version),
    getDesignerDraftVersion: (id: string, version: number) => getDesignerDraftVersion(id, version),
  };
});

vi.mock('../../component-designer/publishCoordinator.service', async () => {
  const actual = await vi.importActual<typeof import('../../component-designer/publishCoordinator.service')>(
    '../../component-designer/publishCoordinator.service',
  );
  return {
    ...actual,
    resolvePublishedDesignerDraftLookup: (lookup: string) => resolvePublishedDesignerDraftLookup(lookup),
  };
});

import { loadPublishedPortalShellLayout } from '../publishedPortalShellLayout.service';

const draftSummary = (
  id: string,
  name: string,
  folder: string,
  updatedAt: string,
) => ({
  id,
  name,
  folder,
  createdAt: updatedAt,
  updatedAt,
});

const storedDraft = (id: string, name: string, folder: string) => ({
  schema: 'component-designer-draft' as const,
  id,
  name,
  folder,
  document: {
    id,
    name,
    schemaVersion: '1',
    rootNodeId: 'root',
    nodes: {},
    diagnostics: [],
    metadata: {
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
    },
  },
  bindingDefinitions: {},
  metadata: {
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-11-28T00:00:00.000Z',
  },
});

describe('publishedPortalShellLayout.service', () => {
  beforeEach(() => {
    invalidatePublishedShellLayoutCache();
    listDesignerDrafts.mockReset();
    getDesignerDraft.mockReset();
    getDesignerDraftVersion.mockReset();
    resolvePublishedDesignerDraftLookup.mockReset();
    listDesignerDrafts.mockReturnValue([]);
    getDesignerDraft.mockReturnValue(null);
    getDesignerDraftVersion.mockReturnValue(null);
    resolvePublishedDesignerDraftLookup.mockReturnValue(null);
  });

  it('loads the built-in app shell when studio-shell has no draft', () => {
    const componentPath = buildDesignerComponentPath(SHELL_DRAFT_FOLDER, 'studio-shell');
    expect(componentPath).toBe('portal-layouts/studio-shell');
    const draft = loadPublishedPortalShellLayout('studio-shell');
    expect(draft.name).toBe('app-shell');
    expect(draft.id).toBe('builtin-app-shell');
    expect(draft.document).toBeTruthy();
  });

  it('returns the built-in app-shell when only general studio-insights drafts exist', () => {
    listDesignerDrafts.mockReturnValue([
      draftSummary('studio-insights-people', 'studio-insights-people', 'general', '2026-11-28T00:00:00.000Z'),
      draftSummary('studio-insights-work', 'studio-insights-work', 'general', '2026-11-27T00:00:00.000Z'),
      draftSummary('studio-insights-ops', 'studio-insights-ops', 'general', '2026-11-26T00:00:00.000Z'),
    ]);
    getDesignerDraft.mockImplementation((id: string) => {
      if (id.startsWith('studio-insights-')) {
        return storedDraft(id, id, 'general');
      }
      return null;
    });

    const draft = loadPublishedPortalShellLayout('studio-shell');

    expect(draft.name).toBe('app-shell');
    expect(draft.id).toBe('builtin-app-shell');
    expect(draft.name.startsWith('studio-insights-')).toBe(false);
    expect(draft.document).toBeTruthy();
  });

  it('keeps an exact studio-shell draft ahead of the built-in app-shell', () => {
    listDesignerDrafts.mockReturnValue([
      draftSummary('studio-insights-people', 'studio-insights-people', 'general', '2026-11-28T00:00:00.000Z'),
      draftSummary('studio-shell-draft', 'studio-shell', 'general', '2026-11-01T00:00:00.000Z'),
    ]);
    getDesignerDraft.mockImplementation((id: string) => {
      if (id === 'studio-shell-draft') {
        return storedDraft(id, 'studio-shell', 'general');
      }
      if (id.startsWith('studio-insights-')) {
        return storedDraft(id, id, 'general');
      }
      return null;
    });

    const draft = loadPublishedPortalShellLayout('studio-shell');

    expect(draft.id).toBe('studio-shell-draft');
    expect(draft.name).toBe('studio-shell');
  });
});
