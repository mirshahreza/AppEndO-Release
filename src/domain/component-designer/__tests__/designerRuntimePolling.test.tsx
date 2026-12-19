/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { render } from '../../../test-support/renderWithProviders';
import { createInitialDesignerState, designerReducer } from '../state';
import { DesignerDocumentPreview } from '../designerRuntimePreview';
import { createGridListResourceBindingDefinition, GRID_LIST_RESOURCE_BINDING_KEY } from '../bindingGridEngine';

/** List requests only; the preview also loads boot data and resolves the data API model. */
const countListCalls = (fetchMock: { mock: { calls: unknown[][] } }): number =>
  fetchMock.mock.calls.filter((call) => String(call[0] ?? '').startsWith('/api/users')).length;

describe('DesignerDocumentPreview Polling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    try {
      delete (document as any).hidden;
      delete (Document.prototype as any).hidden;
    } catch {}
  });

  it('triggers periodic refetch based on pollingIntervalMs when page is visible', async () => {
    let state = createInitialDesignerState();
    state = designerReducer(state, {
      type: 'insert-palette-item',
      itemId: 'heroui.data-grid',
      parentId: state.document.rootNodeId,
    });
    const gridNodeId = state.document.nodes[state.document.rootNodeId].children[0]!;

    state = designerReducer(state, {
      type: 'set-data-source',
      dataSourceId: 'users',
      dataSource: {
        id: 'users',
        name: 'Users',
        endpoint: '/api/users',
        fields: ['id', 'name'],
        pollingIntervalMs: 100,
      },
    });

    state = designerReducer(state, {
      type: 'set-node-binding',
      nodeId: gridNodeId,
      bindingKey: GRID_LIST_RESOURCE_BINDING_KEY,
      definition: createGridListResourceBindingDefinition('users'),
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: [{ id: 1, name: 'Alice' }] }), { status: 200 })
    );

    Object.defineProperty(Document.prototype, 'hidden', {
      configurable: true,
      get: () => false,
    });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => false,
    });

    render(
      <DesignerDocumentPreview
        document={state.document}
        bindingDefinitions={state.bindingDefinitions}
      />
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(countListCalls(fetchMock)).toBe(1);

    await vi.advanceTimersByTimeAsync(100);

    expect(countListCalls(fetchMock)).toBe(2);

    await vi.advanceTimersByTimeAsync(100);
    expect(countListCalls(fetchMock)).toBe(3);
  });

  it('does not trigger refetch when document.hidden is true', async () => {
    let state = createInitialDesignerState();
    state = designerReducer(state, {
      type: 'insert-palette-item',
      itemId: 'heroui.data-grid',
      parentId: state.document.rootNodeId,
    });
    const gridNodeId = state.document.nodes[state.document.rootNodeId].children[0]!;

    state = designerReducer(state, {
      type: 'set-data-source',
      dataSourceId: 'users',
      dataSource: {
        id: 'users',
        name: 'Users',
        endpoint: '/api/users',
        fields: ['id', 'name'],
        pollingIntervalMs: 100,
      },
    });

    state = designerReducer(state, {
      type: 'set-node-binding',
      nodeId: gridNodeId,
      bindingKey: GRID_LIST_RESOURCE_BINDING_KEY,
      definition: createGridListResourceBindingDefinition('users'),
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: [{ id: 1, name: 'Alice' }] }), { status: 200 })
    );

    Object.defineProperty(Document.prototype, 'hidden', {
      configurable: true,
      get: () => true,
    });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => true,
    });

    render(
      <DesignerDocumentPreview
        document={state.document}
        bindingDefinitions={state.bindingDefinitions}
      />
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(countListCalls(fetchMock)).toBe(1);

    await vi.advanceTimersByTimeAsync(200);

    expect(countListCalls(fetchMock)).toBe(1);
  });
});
