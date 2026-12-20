import React from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { TranslationFn } from "../../core/culture/TranslationRuntime";
import { columnCommonKey } from "../../core/culture/translations/cultureKeyHelpers";
import {
  navigationManifestIdSortKey,
  type NavigationManifestSummary,
} from "../../shared/api/contracts/platform/navigation";
import type { AppTableGridColumnDef } from "../../shared/lib/appTableGridQuery";
import { BuiltInBadge } from "../../shared/ui";
import { gridActionsColumnWidthForOverlayLastColumn } from "../../shared/lib/gridRowActions";
import { AppGridRowActions, type GridRowActionItem } from "../../shared/ui/AppGridRowActions";

export type NavigationsGridHandlers = {
  onEdit: (row: NavigationManifestSummary) => void;
  onDelete: (row: NavigationManifestSummary) => void;
};

export const navigationsRowActions = (
  row: NavigationManifestSummary,
  handlers: NavigationsGridHandlers,
  t: TranslationFn,
): GridRowActionItem[] => [
  {
    id: "edit",
    label: t('actions.edit'),
    icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
    intent: 'edit',
    cardLabeled: true,
    onClick: () => handlers.onEdit(row),
  },
  {
    id: "delete",
    label: t('actions.delete'),
    title: row.builtIn ? t('grid.hint.navigations.builtinCannotDelete') : undefined,
    icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
    intent: 'delete',
    disabled: row.builtIn,
    onClick: () => handlers.onDelete(row),
  },
];

export function createNavigationsGridColumns(
  handlers: NavigationsGridHandlers,
  t: TranslationFn,
): AppTableGridColumnDef<NavigationManifestSummary>[] {
  return [
    {
      id: "id",
      label: t(columnCommonKey('id')),
      filter: false,
      card: { role: 'title' },
      getSortValue: (row) => navigationManifestIdSortKey(row),
      renderCell: (row) => (
        <div className="flex items-center gap-2">
          <code className="text-xs font-mono text-slate-700">{row.id}</code>
          {row.builtIn ? (
            <BuiltInBadge />
          ) : null}
        </div>
      ),
    },
    {
      id: "groups",
      label: t(columnCommonKey('groups')),
      filter: false,
      card: { role: 'meta' },
      getSortValue: (row) => row.groupCount,
      renderCell: (row) => (
        <span className="text-xs tabular-nums text-slate-700">{row.groupCount}</span>
      ),
    },
    {
      id: "items",
      label: t(columnCommonKey('items')),
      filter: false,
      card: { role: 'meta' },
      getSortValue: (row) => row.itemCount,
      renderCell: (row) => (
        <span className="text-xs tabular-nums text-slate-700">{row.itemCount}</span>
      ),
    },
    {
      id: "actions",
      label: "",
      sort: false,
      filter: false,
      layout: { hideable: false, resizable: false },
      width: gridActionsColumnWidthForOverlayLastColumn(2),
      card: { role: 'actions' },
      renderCell: (row) => (
        <AppGridRowActions actions={navigationsRowActions(row, handlers, t)} align="end" />
      ),
    },
  ];
}
