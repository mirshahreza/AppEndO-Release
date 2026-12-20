import React from 'react';
import { Copy, Pencil, Settings, Trash2 } from 'lucide-react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { columnCommonKey } from '../../core/culture/translations/cultureKeyHelpers';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';
import { readServerFunctionCatalogTags } from '../../shared/lib/serverFunctionCatalogTags';
import { isPackageServerFunction } from '../../shared/api/contracts/server-functions/packageFunctions';
import { PackageSourceBadge } from '../../shared/packages/PackageSourceBadge';
import { METHOD_THEME } from '../../shared/server-functions/serverFunctionConstants';
import type { ServerFunctionItem } from '../../shared/server-functions/serverFunctionTypes';
import {
  AccessControlActionIcon,
  CatalogSystemTagBadge,
  DevelopmentCatalogCardBadge,
  UiChip,
} from '../../shared/ui';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui/AppGridRowActions';
import { NativeButton } from '../../shared/ui/NativeButton';
import {
  NEUTRAL_BADGE_TONE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../shared/ui/neutralTones';
import {
  APP_TABLE_GRID_EMPTY_VALUE,
  APP_TABLE_GRID_EMPTY_VALUE_CLASS,
} from '../../shared/ui/surfaceClasses';

/** Settings stays inline; the other row actions open from ⋯ with their labels. */
const SERVER_FUNCTION_INLINE_ROW_ACTIONS = 1;
const SERVER_FUNCTION_ACTIONS_COLUMN_WIDTH = gridActionsColumnWidthForOverlayLastColumn(SERVER_FUNCTION_INLINE_ROW_ACTIONS + 1);
const SERVER_FUNCTION_VISIBLE_TAGS = 3;

export type ServerFunctionGridHandlers = {
  onOpen: (fn: ServerFunctionItem) => void;
  onConfigureSettings: (fn: ServerFunctionItem) => void;
  onConfigureAccess: (fn: ServerFunctionItem) => void;
  onRename: (fn: ServerFunctionItem) => void;
  onDuplicate: (fn: ServerFunctionItem) => void;
  onDelete: (fn: ServerFunctionItem) => void;
  isBusy: boolean;
};

const EmptyGridValue: React.FC = () => (
  <span className={APP_TABLE_GRID_EMPTY_VALUE_CLASS}>{APP_TABLE_GRID_EMPTY_VALUE}</span>
);

const formatCatalogDate = (value?: string): string => value?.trim().slice(0, 10) ?? '';

/** Row actions shared by the table cell and the phone card footer. */
export function createServerFunctionRowActions(
  fn: ServerFunctionItem,
  handlers: ServerFunctionGridHandlers,
  t: TranslationFn,
): GridRowActionItem[] {
  const isPackage = isPackageServerFunction(fn);
  const canManage = !fn.isBuiltIn && !isPackage;
  const actions: GridRowActionItem[] = [];
  if (!isPackage) {
    actions.push(
      {
        id: 'settings',
        label: t('serverFunctions.list.action.settings'),
        title: t('serverFunctions.list.action.settingsNamed').replace('{name}', fn.name),
        icon: <Settings className="h-3.5 w-3.5" />,
        intent: 'utility',
        disabled: handlers.isBusy,
        onClick: () => handlers.onConfigureSettings(fn),
      },
      {
        id: 'access',
        label: t('serverFunctions.list.action.access'),
        title: t('serverFunctions.list.action.accessNamed').replace('{name}', fn.name),
        icon: <AccessControlActionIcon className="h-3.5 w-3.5" />,
        intent: 'access',
        disabled: handlers.isBusy,
        onClick: () => handlers.onConfigureAccess(fn),
      },
    );
  }
  if (canManage) {
    actions.push(
      {
        id: 'rename',
        label: t('serverFunctions.list.action.rename'),
        title: t('serverFunctions.list.action.renameNamed').replace('{name}', fn.name),
        icon: <Pencil className="h-3.5 w-3.5" />,
        intent: 'edit',
        disabled: handlers.isBusy,
        onClick: () => handlers.onRename(fn),
      },
      {
        id: 'duplicate',
        label: t('serverFunctions.list.action.duplicate'),
        title: t('serverFunctions.list.action.duplicateNamed').replace('{name}', fn.name),
        icon: <Copy className="h-3.5 w-3.5" />,
        intent: 'utility',
        disabled: handlers.isBusy,
        onClick: () => handlers.onDuplicate(fn),
      },
      {
        id: 'delete',
        label: t('actions.delete'),
        title: t('serverFunctions.list.action.deleteNamed').replace('{name}', fn.name),
        icon: <Trash2 className="h-3.5 w-3.5" />,
        intent: 'delete',
        disabled: handlers.isBusy,
        onClick: () => handlers.onDelete(fn),
      },
    );
  }
  return actions;
}

function renderSourceBadge(fn: ServerFunctionItem, t: TranslationFn): React.ReactNode {
  if (isPackageServerFunction(fn)) {
    return <PackageSourceBadge packageId={fn.packageId} packageDisplayName={fn.packageDisplayName} />;
  }
  if (fn.isBuiltIn) {
    // Built-in is the common case here, so it stays neutral; only custom and package rows carry a hue.
    return <DevelopmentCatalogCardBadge className={NEUTRAL_BADGE_TONE_CLASS}>{t('grid.badge.builtin')}</DevelopmentCatalogCardBadge>;
  }
  return <CatalogSystemTagBadge tag="custom">{t('grid.badge.custom')}</CatalogSystemTagBadge>;
}

export function createServerFunctionGridColumns(
  handlers: ServerFunctionGridHandlers,
  t: TranslationFn,
  options: { showTags: boolean },
): AppTableGridColumnDef<ServerFunctionItem>[] {
  const columns: AppTableGridColumnDef<ServerFunctionItem>[] = [
    {
      id: 'name',
      label: t(columnCommonKey('name')),
      width: 200,
      minWidth: 160,
      card: { role: 'title' },
      renderCell: (fn) => (
        <NativeButton
          type="button"
          dir="ltr"
          onClick={() => handlers.onOpen(fn)}
          aria-label={t('serverFunctions.list.openNamed').replace('{name}', fn.name)}
          className={`max-w-full truncate rounded-sm font-mono text-xs font-semibold ${TEXT_STRONG_CLASS} underline-offset-2 hover:text-primary-700 hover:underline`}
        >
          {fn.name}
        </NativeButton>
      ),
    },
    {
      id: 'method',
      label: t(columnCommonKey('method')),
      width: 88,
      card: { role: 'field', label: t(columnCommonKey('method')) },
      renderCell: (fn) => (
        <DevelopmentCatalogCardBadge className={METHOD_THEME[fn.method].badge}>
          {fn.method}
        </DevelopmentCatalogCardBadge>
      ),
    },
    {
      id: 'path',
      label: t(columnCommonKey('path')),
      minWidth: 220,
      card: { role: 'subtitle' },
      renderCell: (fn) => (
        fn.path ? <span dir="ltr" className={`font-mono text-xs ${TEXT_MUTED_CLASS}`}>{fn.path}</span> : <EmptyGridValue />
      ),
    },
    {
      id: 'source',
      label: t(columnCommonKey('source')),
      width: 120,
      // Phone: the Built-in filter already answers "which source"; the card keeps one row less.
      card: { role: 'field', label: t(columnCommonKey('source')), phoneRole: 'hidden' },
      renderCell: (fn) => renderSourceBadge(fn, t),
    },
    {
      id: 'tags',
      label: t('serverFunctions.list.column.tags'),
      width: 160,
      card: { role: 'field', label: t('serverFunctions.list.column.tags'), phoneRole: 'hidden' },
      renderCell: (fn) => {
        const tags = readServerFunctionCatalogTags(fn.metadataJson);
        if (tags.length === 0) {
          return <EmptyGridValue />;
        }
        return (
          <span className="flex flex-wrap gap-1">
            {tags.slice(0, SERVER_FUNCTION_VISIBLE_TAGS).map((tag) => (
              <UiChip key={tag.toLowerCase()} size="sm" variant="soft" color="default">{tag}</UiChip>
            ))}
            {tags.length > SERVER_FUNCTION_VISIBLE_TAGS ? (
              <span className={`text-xs ${TEXT_MUTED_CLASS}`}>+{tags.length - SERVER_FUNCTION_VISIBLE_TAGS}</span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'updated',
      label: t(columnCommonKey('updated')),
      width: 112,
      card: { role: 'field', label: t(columnCommonKey('updated')) },
      renderCell: (fn) => {
        const date = formatCatalogDate(fn.updated_at);
        return date ? <span dir="ltr" className={`text-xs tabular-nums ${TEXT_SECONDARY_CLASS}`}>{date}</span> : <EmptyGridValue />;
      },
    },
    {
      id: 'actions',
      label: '',
      width: SERVER_FUNCTION_ACTIONS_COLUMN_WIDTH,
      sort: false,
      filter: false,
      layout: { hideable: false, resizable: false },
      headerClassName: 'text-end',
      cellClassName: 'text-end',
      card: { role: 'actions' },
      renderCell: (fn) => (
        <AppGridRowActions
          align="end"
          maxVisible={SERVER_FUNCTION_INLINE_ROW_ACTIONS}
          actions={createServerFunctionRowActions(fn, handlers, t)}
        />
      ),
    },
  ];
  // Tags only earn a column when some function has them.
  return options.showTags ? columns : columns.filter((column) => column.id !== 'tags');
}
