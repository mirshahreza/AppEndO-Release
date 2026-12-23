// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CultureProvider } from '../../../core/culture/CultureContext';
import { BaseTreeGrid } from '../BaseTreeGrid';

type Row = { id: string; parentId: string | null; depth: number };
const rows: Row[] = [{ id: 'a', parentId: null, depth: 0 }];

const Grid: React.FC<{ layout: 'table' | 'hybrid-stacked' }> = ({ layout }) => (
  <CultureProvider cultureId="us" translationBundleSource="embedded">
    <BaseTreeGrid<Row>
      rows={rows}
      columns={[{ key: 'size', header: 'Size', renderCell: () => '42' }]}
      expandedById={{}}
      loadingByParent={{}}
      layout={layout}
      getNodeLabel={(row) => `Node ${row.id}`}
      onToggleExpand={() => undefined}
      onMove={async () => undefined}
    />
  </CultureProvider>
);

afterEach(cleanup);

describe('BaseTreeGrid layout switch', () => {
  it('survives the viewport crossing the phone breakpoint in both directions', () => {
    const { rerender } = render(<Grid layout="table" />);
    expect(screen.getByRole('table')).toBeTruthy();
    rerender(<Grid layout="hybrid-stacked" />);
    expect(screen.getByRole('list')).toBeTruthy();
    rerender(<Grid layout="table" />);
    expect(screen.getByRole('table')).toBeTruthy();
  });
});
