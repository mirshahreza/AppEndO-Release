/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CultureProvider } from '../../../core/culture/CultureContext';
import { DesignerRuntimeAppTableGrid, gridHasVisibleChildNode } from '../DesignerRuntimeAppTableGrid';
import { APP_TABLE_GRID_PALETTE_ITEM_ID } from '../designerDataGridColumns';
import { DESIGNER_PALETTE_ITEM_ID_PROP } from '../propRegistry';
import { createInitialDesignerState } from '../state';
import type { DesignerDocument, DesignerNode } from '../types';

const buildDocument = (childClassNames: string[]): { document: DesignerDocument; grid: DesignerNode } => {
  const base = createInitialDesignerState().document;
  const children = childClassNames.map((className, order): DesignerNode => ({
    ...base.nodes[base.rootNodeId],
    id: `child-${order}`,
    parentId: 'grid',
    order,
    children: [],
    props: { className },
  }));
  const grid: DesignerNode = {
    ...base.nodes[base.rootNodeId],
    id: 'grid',
    parentId: base.rootNodeId,
    order: 0,
    children: children.map((child) => child.id),
    props: { [DESIGNER_PALETTE_ITEM_ID_PROP]: APP_TABLE_GRID_PALETTE_ITEM_ID },
  };
  return {
    grid,
    document: {
      ...base,
      nodes: { ...base.nodes, grid, ...Object.fromEntries(children.map((child) => [child.id, child])) },
    },
  };
};

const renderChildrenRow = (childClassNames: string[], mode: 'design' | 'runtime'): HTMLElement => {
  const { document, grid } = buildDocument(childClassNames);
  const { getByTestId } = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <CultureProvider cultureId="us">
          <DesignerRuntimeAppTableGrid
            node={grid}
            options={{ mode, designerDocument: document, children: <i data-testid="grid-child" /> }}
          />
        </CultureProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return getByTestId('grid-child').closest<HTMLElement>('.shrink-0')!;
};

describe('App Table Grid children row', () => {
  afterEach(cleanup);

  it.each([
    [['hidden'], false],
    [['hidden', 'hidden px-2'], false],
    [['hidden', 'px-2'], true],
    [['hidden lg:flex'], true],
    [['lg:hidden'], true],
    [[''], true],
  ])('finds a visible child in %j: %s', (childClassNames, expected) => {
    const { document, grid } = buildDocument(childClassNames);
    expect(gridHasVisibleChildNode(grid, document)).toBe(expected);
  });

  it('keeps no margin above the grid header when every child is hidden', () => {
    expect(renderChildrenRow(['hidden'], 'runtime').classList.contains('mb-2')).toBe(false);
  });

  it('keeps the margin for a visible child, and always on the design canvas', () => {
    expect(renderChildrenRow(['px-2'], 'runtime').classList.contains('mb-2')).toBe(true);
    cleanup();
    expect(renderChildrenRow(['hidden'], 'design').classList.contains('mb-2')).toBe(true);
  });
});
