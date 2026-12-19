import { describe, expect, it } from 'vitest';
import {
  getBuiltInComponentRecord,
  listBuiltInComponentSummaries,
} from '../../../../../domain/component-designer/layout-presets/builtInComponents';
import type { DesignerDocument } from '../../../../../domain/component-designer/types';
import { collectStructuralLayoutErrors as collectLayoutErrors } from '../../../../../domain/component-designer/validation';
import { executeDraftComponentLayout } from '../draftComponentLayout';

const builtInDocument = (id: string): DesignerDocument => {
  const record = getBuiltInComponentRecord(id);
  if (!record) throw new Error(`${id} preset is missing`);
  return structuredClone(record.document);
};

/** A button placed straight under a container: the MQA-5 WF-3 layout the Designer flags. */
const withButtonUnderContainer = (document: DesignerDocument): DesignerDocument | null => {
  const container = Object.values(document.nodes).find((node) => node.type === 'container');
  if (!container) return null;
  const buttonId = 'wf3-button';
  return {
    ...document,
    nodes: {
      ...document.nodes,
      [container.id]: { ...container, children: [...container.children, buttonId] },
      [buttonId]: { id: buttonId, type: 'button', props: { text: 'View all releases' }, children: [], parentId: container.id } as never,
    },
  };
};

describe('executeDraftComponentLayout', () => {
  it('creates a CRUD template draft from templateId', async () => {
    const result = await executeDraftComponentLayout({
      name: 'Roles CRUD',
      templateId: 'contact-form',
      folder: 'admin',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data?.layoutId).toBeTruthy();
      expect(result.data?.name).toBe('Roles CRUD');
      expect(result.data?.folder).toBe('admin');
      expect((result.data?.nodeCount ?? 0) > 0).toBe(true);
    }
  });

  it('requires a component name', async () => {
    const result = await executeDraftComponentLayout({ name: '   ' });
    expect(result.ok).toBe(false);
  });

  it('rejects a layout the Designer flags as invalid and says what to fix (MQA-5 WF-3)', async () => {
    const invalid = withButtonUnderContainer(builtInDocument('builtin-changelog'));
    expect(invalid).not.toBeNull();
    expect(collectLayoutErrors(invalid!).length).toBeGreaterThan(0);

    const result = await executeDraftComponentLayout({ name: 'changelog', document: invalid });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('invalid_layout');
    expect(result.summary).toMatch(/cannot be placed under parent type 'container'/);
  });

  it('keeps the open canvas layout id when editing a document (MQA-5 WF-3)', async () => {
    const document = builtInDocument('builtin-changelog');
    expect(document.id).toBe('builtin-changelog');
    const result = await executeDraftComponentLayout({ name: 'changelog', document });
    expect(result.ok).toBe(true);
    const { getAgentDraft } = await import('../agentDraftStore');
    const draftId = (result.data as { draftId: string }).draftId;
    const draft = getAgentDraft(draftId) as { document: DesignerDocument } | undefined;
    expect(draft?.document.id).toBe('builtin-changelog');
  });

  it('no built-in preset has a structural layout error, so every template stays usable', () => {
    const failing = listBuiltInComponentSummaries()
      .map((summary) => getBuiltInComponentRecord(summary.id))
      .filter((record): record is NonNullable<typeof record> => Boolean(record))
      .map((record) => ({ id: record.id, errors: collectLayoutErrors(record.document) }))
      .filter((entry) => entry.errors.length > 0)
      .map((entry) => `${entry.id}: ${entry.errors[0]}`);
    expect(failing).toEqual([]);
  });
});
