import { describe, expect, it } from 'vitest';
import type { DbEnrichmentObjectSummary } from '../../../shared/api/contracts/db-enrichment';
import { TOOLBAR_FILTER_RADIO_ALL_VALUE } from '../../../shared/ui';
import { filterEnrichmentObjects } from '../components/DbEnrichmentExplorerTab';
import { findInvalidPattern } from '../components/DbEnrichmentSettingsModal';
import { formatDuration, formatPercent } from '../utils/dbEnrichmentLabels';

const summary = (patch: Partial<DbEnrichmentObjectSummary>): DbEnrichmentObjectSummary => ({
  objectType: 'TABLE',
  objectName: 'orders',
  tablePurpose: null,
  tableConfidence: null,
  status: 'pending',
  importance: null,
  rowCount: null,
  childCount: 0,
  childDescribedCount: 0,
  ...patch,
});

describe('filterEnrichmentObjects', () => {
  const items = [
    summary({ objectName: 'orders', tablePurpose: 'Customer purchases.' }),
    summary({ objectName: 'v_open_orders', objectType: 'VIEW' }),
    summary({ objectName: 'usp_close', objectType: 'PROCEDURE' }),
  ];

  it('matches the name or the purpose, case ignored', () => {
    expect(filterEnrichmentObjects(items, 'ORDERS', TOOLBAR_FILTER_RADIO_ALL_VALUE).map((item) => item.objectName)).toEqual(['orders', 'v_open_orders']);
    expect(filterEnrichmentObjects(items, 'purchase', TOOLBAR_FILTER_RADIO_ALL_VALUE).map((item) => item.objectName)).toEqual(['orders']);
  });

  it('filters by object type', () => {
    expect(filterEnrichmentObjects(items, '', 'PROCEDURE').map((item) => item.objectName)).toEqual(['usp_close']);
    expect(filterEnrichmentObjects(items, '  ', TOOLBAR_FILTER_RADIO_ALL_VALUE)).toHaveLength(3);
  });
});

describe('findInvalidPattern', () => {
  it('returns the first pattern that is not a regular expression', () => {
    expect(findInvalidPattern(['^tmp_', '_bak$'])).toBeNull();
    expect(findInvalidPattern(['^tmp_', '(unclosed', '['])).toBe('(unclosed');
  });
});

describe('labels', () => {
  it('formats run durations and shares', () => {
    expect(formatDuration('2026-12-19T10:00:00Z', '2026-12-19T10:01:05Z')).toBe('1:05');
    expect(formatDuration('2026-12-19T10:00:00Z', '2026-12-19T11:02:03Z')).toBe('1:02:03');
    expect(formatDuration(null, '2026-12-19T10:00:00Z')).toBe('—');
    expect(formatPercent(0.856)).toBe('86%');
    expect(formatPercent(null)).toBe('—');
  });
});
