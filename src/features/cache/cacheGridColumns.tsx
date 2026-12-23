import React from 'react';
import { Eye, Trash2 } from 'lucide-react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { columnCommonKey } from '../../core/culture/translations/cultureKeyHelpers';
import type { CacheEntryRecord } from '../../shared/api/contracts/cache/types';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui/AppGridRowActions';
import { CACHE_METRIC_COLUMN_WIDTH } from './constants';
import { formatCacheSize } from './utils';

export type CacheGridColumnHandlers = {
  onView: (item: CacheEntryRecord) => void;
  onEvict: (cacheKey: string) => void;
};

export const cacheRowActions = (
  item: CacheEntryRecord,
  handlers: CacheGridColumnHandlers,
  t: TranslationFn,
): GridRowActionItem[] => [
  {
    id: 'view',
    label: t('actions.view'),
    icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
    intent: 'view',
    cardLabeled: true,
    disabled: !item.cacheKey,
    onClick: () => handlers.onView(item),
  },
  {
    id: 'evict',
    label: t('actions.evict'),
    icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
    intent: 'delete',
    disabled: !item.cacheKey,
    onClick: () => handlers.onEvict(item.cacheKey),
  },
];

export function createCacheGridColumns(
  handlers: CacheGridColumnHandlers,
  t: TranslationFn,
): AppTableGridColumnDef<CacheEntryRecord>[] {
  return [
    {
      id: 'cacheKey',
      label: t(columnCommonKey('cacheKey')),
      cellClassName: 'font-mono font-normal text-slate-900',
      card: { role: 'title' },
      // Cache keys are Latin identifiers: keep them left-to-right inside RTL pages.
      renderCell: (item) => (
        <span dir="ltr" className="inline-block max-w-full truncate align-bottom">{item.cacheKey}</span>
      ),
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'cacheType',
      label: t(columnCommonKey('type')),
      width: CACHE_METRIC_COLUMN_WIDTH,
      headerClassName: '!p-0',
      cellClassName: '!p-0 text-slate-500',
      card: { role: 'subtitle' },
      renderCell: (item) => item.cacheType,
      sort: false,
      filter: {
        mode: 'server',
        type: 'text',
        placeholder: t('grid.filter.type'),
      },
    },
    {
      id: 'sizeBytes',
      label: t(columnCommonKey('size')),
      width: CACHE_METRIC_COLUMN_WIDTH,
      headerClassName: '!p-0',
      cellClassName: '!p-0 text-slate-500 font-mono',
      card: { role: 'field', label: t(columnCommonKey('size')) },
      renderCell: (item) => <bdi dir="ltr">{formatCacheSize(item.sizeBytes)}</bdi>,
      sort: { mode: 'server' },
      filter: {
        mode: 'server',
        type: 'text',
        placeholder: t('grid.filter.size'),
      },
    },
    {
      id: 'hitCount',
      label: t(columnCommonKey('hits')),
      width: CACHE_METRIC_COLUMN_WIDTH,
      headerClassName: '!p-0',
      cellClassName: '!p-0 text-slate-900 font-bold',
      card: { role: 'field', label: t(columnCommonKey('hits')) },
      renderCell: (item) => item.hitCount.toLocaleString(),
      sort: { mode: 'server' },
      filter: {
        mode: 'server',
        type: 'text',
        placeholder: t('grid.filter.hits'),
      },
    },
    {
      id: 'actions',
      label: '',
      layout: { hideable: false, resizable: false },
      width: gridActionsColumnWidthForOverlayLastColumn(2),
      card: { role: 'actions' },
      renderCell: (item) => <AppGridRowActions actions={cacheRowActions(item, handlers, t)} align="end" />,
      sort: false,
      filter: false,
    },
  ];
}
