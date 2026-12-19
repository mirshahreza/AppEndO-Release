/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithRouter as render } from '../../../test-support/renderWithProviders';
import '@testing-library/jest-dom/vitest';
import { CultureContext } from '../../../core/culture/CultureContext';
import { DesignerGridRichCell, resolveDesignerGridBaseInfoCultureLabel } from '../designerGridRichCellRuntime';
import type { DesignerDataGridColumn } from '../designerGridRichCellColumns';

const arabic: Record<string, string> = {
  'base_info.title.101.002.003': 'منشور',
  'base_info.title.101.004.001': 'الإنجليزية',
};
const translate = (key: string) => arabic[key] ?? key;
const cultureValue = {
  cultureId: 'iq', locale: 'ar-IQ', language: 'ar', calendar: 'gregorian', direction: 'rtl', timezone: 'Asia/Baghdad',
  t: translate, ready: true,
} as unknown as React.ContextType<typeof CultureContext>;

const statusColumn: DesignerDataGridColumn = {
  key: 'statusCode',
  label: 'Status',
  cellKind: 'status-badge',
  cellFields: { labelField: 'statusCodeTitle', labelFallbackField: 'statusCode' },
};
const languageColumn: DesignerDataGridColumn = {
  key: 'languageCode',
  label: 'Language',
  cellKind: 'lookup',
  cellFields: { labelField: 'languageCodeTitle', labelFallbackField: 'languageCode' },
};

const renderCell = (row: Record<string, unknown>, column: DesignerDataGridColumn) => render(
  <CultureContext.Provider value={cultureValue}>
    <DesignerGridRichCell row={row} column={column} mode="runtime" canInvokeCellClick={false} onCellClick={() => undefined} />
  </CultureContext.Provider>,
);

describe('Base Info values in grid cells follow the culture', () => {
  afterEach(cleanup);

  it('resolves base_info.title.<id> for a Base Info code and nothing for other values', () => {
    expect(resolveDesignerGridBaseInfoCultureLabel({ statusCode: '101.002.003' }, statusColumn, translate)).toBe('منشور');
    expect(resolveDesignerGridBaseInfoCultureLabel({ statusCode: '101.002.009' }, statusColumn, translate)).toBe('');
    expect(resolveDesignerGridBaseInfoCultureLabel({ statusCode: 'PUBLISHED' }, statusColumn, translate)).toBe('');
    expect(resolveDesignerGridBaseInfoCultureLabel({ statusCode: '101.002.003' }, statusColumn, undefined)).toBe('');
  });

  it('shows the culture title on a status chip even when the API enriched an English title', () => {
    renderCell({ statusCode: '101.002.003', statusCodeTitle: 'Published' }, statusColumn);
    expect(screen.getByText('منشور')).toBeInTheDocument();
    expect(screen.queryByText('Published')).not.toBeInTheDocument();
  });

  it('shows the culture title in a lookup cell and falls back to the enriched title without a key', () => {
    renderCell({ languageCode: '101.004.001', languageCodeTitle: 'English' }, languageColumn);
    expect(screen.getByText('الإنجليزية')).toBeInTheDocument();
    cleanup();
    renderCell({ languageCode: '101.004.009', languageCodeTitle: 'Kurdish' }, languageColumn);
    expect(screen.getByText('Kurdish')).toBeInTheDocument();
  });
});
