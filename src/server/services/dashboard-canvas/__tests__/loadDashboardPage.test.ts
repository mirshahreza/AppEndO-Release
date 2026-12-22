import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDesignerDraft = vi.fn();
const getDesignerDraftVersion = vi.fn();
const listDesignerPublishEntriesForDraft = vi.fn();
vi.mock('../../../domain/component-designer/drafts', () => ({ getDesignerDraft, getDesignerDraftVersion }));
vi.mock('../../../domain/component-designer/publishIo', () => ({ listDesignerPublishEntriesForDraft }));

const { collectDeveloperWidgetNodeIds, loadDashboardPage } = await import('../dashboardCanvas.service');
const record = (id: string) => ({ document: { id, rootNodeId: 'root', nodes: { root: { id: 'root', props: {} } } } });

describe('loadDashboardPage', () => {
  beforeEach(() => {
    getDesignerDraft.mockReset().mockReturnValue(null);
    getDesignerDraftVersion.mockReset().mockReturnValue(null);
    listDesignerPublishEntriesForDraft.mockReset().mockReturnValue([]);
  });

  it('reads the published version when the page has no draft', () => {
    listDesignerPublishEntriesForDraft.mockReturnValue([{ entry: { draftId: 'sales', publishedVersion: 3 } }]);
    getDesignerDraftVersion.mockReturnValue(record('published'));
    expect(loadDashboardPage('sales').document.id).toBe('published');
    expect(getDesignerDraftVersion).toHaveBeenCalledWith('sales', 3);
  });

  it('keeps using the draft when there is one', () => {
    getDesignerDraft.mockReturnValue(record('draft'));
    expect(loadDashboardPage('sales').document.id).toBe('draft');
  });

  it('refuses an unknown page', () => {
    expect(() => loadDashboardPage('nope')).toThrow('Dashboard page was not found.');
  });
});

describe('collectDeveloperWidgetNodeIds', () => {
  it('knows widgets by the palette id the designer stores, so their size and visibility can be saved', () => {
    const nodes = {
      canvas: { id: 'canvas', props: { _designerPaletteItemId: 'viz.dashboard-canvas' } },
      chart: { id: 'chart', props: { _designerPaletteItemId: 'viz.chart-bar' } },
    };
    const document = { id: 'd', rootNodeId: 'canvas', nodes } as unknown as Parameters<typeof collectDeveloperWidgetNodeIds>[0];
    expect([...collectDeveloperWidgetNodeIds(document)]).toEqual(['chart']);
  });
});
