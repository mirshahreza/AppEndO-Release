import React from 'react';
import { ArrowUpCircle, Trash2 } from 'lucide-react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { CatalogSystemTagBadge } from '../../shared/ui';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui/AppGridRowActions';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';
import {
  NEUTRAL_BADGE_TONE_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../shared/ui/neutralTones';
import type { LibraryGridRow } from './types';

const LIBRARY_ACTIONS_COLUMN_WIDTH = gridActionsColumnWidthForOverlayLastColumn(2);

type LibraryGridColumnHandlers = {
  onUpgrade: (row: LibraryGridRow) => void;
  onUninstall: (row: LibraryGridRow) => void;
  pendingName: string | null;
};

/** Built-in (core) libraries are provided by the platform: they carry no row actions. */
export function createLibraryCardRowActions(
  row: LibraryGridRow,
  handlers: LibraryGridColumnHandlers,
  t: TranslationFn,
): GridRowActionItem[] {
  if (row.core) return [];
  const busy = handlers.pendingName === row.name;
  return [
    {
      id: 'upgrade',
      label: t('libraries.list.upgrade'),
      icon: <ArrowUpCircle className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'edit',
      cardLabeled: true,
      disabled: busy,
      onClick: () => handlers.onUpgrade(row),
    },
    {
      id: 'uninstall',
      label: t('actions.uninstall'),
      icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'delete',
      disabled: busy,
      onClick: () => handlers.onUninstall(row),
    },
  ];
}

export function createLibraryGridColumns(
  handlers: LibraryGridColumnHandlers,
  t: TranslationFn,
): AppTableGridColumnDef<LibraryGridRow>[] {
  return [
    {
      id: 'name',
      label: t('columns.common.name'),
      minWidth: 200,
      card: { role: 'title' },
      renderCell: (row) => (
        <span dir="ltr" className={`inline-block max-w-full truncate font-mono text-xs ${TEXT_STRONG_CLASS}`}>
          {row.name}
        </span>
      ),
    },
    {
      id: 'version',
      label: t('columns.common.version'),
      width: 112,
      card: { role: 'meta' },
      renderCell: (row) => (
        row.version ? (
          <span dir="ltr" className={`font-mono text-xs ${TEXT_SECONDARY_CLASS}`}>{row.version}</span>
        ) : null
      ),
    },
    {
      id: 'kind',
      label: t('columns.common.type'),
      width: 120,
      card: { role: 'meta' },
      renderCell: (row) => (row.core ? (
        <CatalogSystemTagBadge tag="builtin" className={NEUTRAL_BADGE_TONE_CLASS}>
          {t('grid.filter.builtInYes')}
        </CatalogSystemTagBadge>
      ) : (
        <CatalogSystemTagBadge tag="custom">{t('grid.filter.builtInNo')}</CatalogSystemTagBadge>
      )),
    },
    {
      id: 'requestedBy',
      label: t('libraries.list.requestedBy'),
      width: 200,
      card: { role: 'field', label: t('libraries.list.requestedBy') },
      renderCell: (row) => (
        row.requestedBy.length > 0 ? (
          <span className={`text-xs ${TEXT_SECONDARY_CLASS}`}>{row.requestedBy.join(', ')}</span>
        ) : null
      ),
    },
    {
      id: 'actions',
      label: '',
      width: LIBRARY_ACTIONS_COLUMN_WIDTH,
      sort: false,
      filter: false,
      layout: { hideable: false, resizable: false },
      headerClassName: 'text-end',
      cellClassName: 'text-end',
      card: { role: 'actions' },
      renderCell: (row) => (
        <AppGridRowActions
          align="end"
          actions={createLibraryCardRowActions(row, handlers, t)}
        />
      ),
    },
  ];
}
