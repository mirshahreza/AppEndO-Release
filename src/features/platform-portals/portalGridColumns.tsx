import React from 'react';
import { Link } from 'react-router-dom';
import { Copy, ListTree, Pencil, Trash2 } from 'lucide-react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { columnCommonKey, columnsPortalsKey } from '../../core/culture/translations/cultureKeyHelpers';
import { AccessControlActionIcon, BuiltInBadge } from '../../shared/ui';
import { NativeButton } from '../../shared/ui/NativeButton';
import type {
  ExperienceManifestPortal,
} from '../../shared/api/contracts/platform/experienceManifest';
import {
  portalUsesRedirectEntry,
  formatPortalUrlSegment,
  portalSupportsNavigation,
  isBuiltInPortal,
  isBuiltInHomePortal,
  isBuiltInStudioPortal,
  isBuiltInComponentAlonePortal,
  isOperatorHiddenBuiltinPortal,
} from '../../shared/api/contracts/platform/experienceManifest';
import { formatAuthRolesLabel } from '../../app/guards/roleAccess';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { TYPE_CAPTION_CLASS, TYPE_IDENTIFIER_CLASS } from '../../shared/ui/typographyRoles';
import { renderBooleanIcon } from '../../shared/lib/gridCellRenderers';
import { formatPortalLayoutDisplay, canOpenPortalLayoutInDesigner } from '../../shared/platform-portals/portalDesigner';
import { PackageSourceBadge } from '../../shared/packages/PackageSourceBadge';
import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui/AppGridRowActions';

export type ApplicationGridHandlers = {
  onEdit: (index: number, row: ExperienceManifestPortal) => void;
  /** Null when Client Components is turned off: the layout shows as text. */
  resolveEditLayoutHref: ((row: ExperienceManifestPortal) => string) | null;
  onNavigations: (index: number, row: ExperienceManifestPortal) => void;
  onAccess: (index: number, row: ExperienceManifestPortal) => void;
  onDuplicate: (index: number, row: ExperienceManifestPortal) => void;
  onDelete: (index: number, row: ExperienceManifestPortal) => void;
  resolveRowIndex: (row: ExperienceManifestPortal) => number;
};

export function portalRowActions(
  row: ExperienceManifestPortal,
  handlers: ApplicationGridHandlers,
  t: TranslationFn,
): GridRowActionItem[] {
  const index = handlers.resolveRowIndex(row);
  const isRootApplication = isBuiltInHomePortal(row);
  const isStudioBuiltIn = isBuiltInStudioPortal(row);
  const isComponentAloneBuiltIn = isBuiltInComponentAlonePortal(row);
  const duplicateDisabled = isRootApplication || isComponentAloneBuiltIn;
  const deleteDisabled = isBuiltInPortal(row);
  return [
    {
      id: 'edit',
      label: t(columnsPortalsKey('editPortal')),
      icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'edit',
      cardLabeled: true,
      onClick: () => handlers.onEdit(index, row),
    },
    {
      id: 'duplicate',
      label: t(columnsPortalsKey('duplicateApplication')),
      title: duplicateDisabled ? t(columnsPortalsKey('duplicateBlocked')) : undefined,
      icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'view',
      disabled: duplicateDisabled,
      onClick: () => handlers.onDuplicate(index, row),
    },
    {
      id: 'delete',
      label: t(columnsPortalsKey('deleteApplication')),
      title: isRootApplication
        ? t(columnsPortalsKey('deleteRootBlocked'))
        : isStudioBuiltIn
          ? t(columnsPortalsKey('deleteStudioBlocked'))
          : isComponentAloneBuiltIn
            ? t(columnsPortalsKey('deleteComponentAloneBlocked'))
            : undefined,
      icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'delete',
      disabled: deleteDisabled,
      onClick: () => handlers.onDelete(index, row),
    },
  ];
}

export function createPortalGridColumns(
  handlers: ApplicationGridHandlers,
  t: TranslationFn,
): AppTableGridColumnDef<ExperienceManifestPortal>[] {
  return [
    {
      id: 'name',
      label: t(columnCommonKey('name')),
      width: 200,
      layout: { pinned: 'left' },
      sort: false,
      filter: false,
      card: { role: 'title' },
      renderCell: (row) => {
        const index = handlers.resolveRowIndex(row);
        const url = formatPortalUrlSegment(row.segment);

        return (
          <div className="flex flex-col gap-[2px]">
            <div className="flex items-center gap-2">
              <NativeButton
                type="button"
                onClick={() => handlers.onEdit(index, row)}
                title={t(columnsPortalsKey('editPortal'))}
                aria-label={t(columnsPortalsKey('editPortalNamed')).replace('{name}', row.name)}
                className="text-start text-sm font-semibold text-indigo-600 underline-offset-2 hover:text-indigo-700 hover:underline"
              >
                {row.name}
              </NativeButton>
              {isOperatorHiddenBuiltinPortal(row) ? (
                <BuiltInBadge />
              ) : null}
              {row.ownerPackageId ? (
                <PackageSourceBadge
                  packageId={row.ownerPackageId}
                  packageDisplayName={row.packageDisplayName}
                />
              ) : null}
            </div>
            <p className="ps-[4px] text-xs text-slate-500">
              {t(columnsPortalsKey('urlPrefix'))}{' '}
              <code dir="ltr" className="font-mono text-slate-700">{url}</code>
            </p>
          </div>
        );
      },
    },
    {
      id: 'layout',
      label: t(columnCommonKey('layout')),
      width: 170,
      sort: false,
      filter: false,
      card: { role: 'subtitle' },
      renderCell: (row) => {
        if (portalUsesRedirectEntry(row)) {
          return (
            <span className="inline-flex items-center gap-1 text-xs text-slate-600">
              <span aria-hidden="true" className="rtl:-scale-x-100">→</span>
              <bdi dir="ltr">
                {row.redirectToCulture}/{formatPortalUrlSegment(row.redirectToSegment ?? '').replace(/^\//, '')}
              </bdi>
            </span>
          );
        }

        const layoutLabel = formatPortalLayoutDisplay(row);

        if (!handlers.resolveEditLayoutHref || !canOpenPortalLayoutInDesigner(row)) {
          return (
            <code dir="ltr" className="text-xs font-mono text-slate-700">
              {layoutLabel}
            </code>
          );
        }

        return (
          <Link
            to={handlers.resolveEditLayoutHref(row)}
            title={t(columnsPortalsKey('editLayout'))}
            aria-label={t(columnsPortalsKey('editLayout'))}
            dir="ltr"
            className="text-xs font-mono text-indigo-600 underline-offset-2 hover:text-indigo-700 hover:underline"
          >
            {layoutLabel}
          </Link>
        );
      },
    },
    {
      id: 'defaultCulture',
      label: t(columnsPortalsKey('defaultCulture')),
      width: 136,
      sort: false,
      filter: false,
      card: { role: 'field', label: t(columnsPortalsKey('defaultCulture')), phoneRole: 'hidden' },
      renderCell: (row) => {
        if (portalUsesRedirectEntry(row)) {
          return <span className={`${TYPE_CAPTION_CLASS} opacity-50`}>—</span>;
        }
        return row.defaultCulture
          ? <code className={TYPE_IDENTIFIER_CLASS}>{row.defaultCulture}</code>
          : <span className={`${TYPE_CAPTION_CLASS} opacity-70`}>{t('portals.defaultCultureAppDefault')}</span>;
      },
    },
    {
      id: 'navigations',
      label: t(columnCommonKey('navigations')),
      width: 120,
      sort: false,
      filter: false,
      card: { role: 'field', label: t(columnCommonKey('navigations')) },
      renderCell: (row) => {
        const index = handlers.resolveRowIndex(row);
        const isRedirect = !portalSupportsNavigation(row);

        return (
          <NativeButton
            type="button"
            onClick={() => handlers.onNavigations(index, row)}
            disabled={isRedirect}
            title={isRedirect ? t(columnsPortalsKey('navigationsDisabledRedirect')) : t(columnsPortalsKey('manageNavigations'))}
            aria-label={t(columnsPortalsKey('manageNavigations'))}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold underline-offset-2 disabled:cursor-not-allowed ${
              isRedirect
                ? 'text-slate-400'
                : 'text-indigo-600 hover:text-indigo-700 hover:underline'
            }`}
          >
            <ListTree className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t(columnCommonKey('navigations'))}
          </NativeButton>
        );
      },
    },
    {
      id: 'access',
      label: t(columnCommonKey('access')),
      width: 170,
      sort: false,
      filter: false,
      card: { role: 'field', label: t(columnCommonKey('access')) },
      renderCell: (row) => {
        if (portalUsesRedirectEntry(row)) {
          return <span className="text-xs text-slate-400">—</span>;
        }

        const index = handlers.resolveRowIndex(row);
        const accessLabel = formatAuthRolesLabel(row.auth, t);

        return (
          <NativeButton
            type="button"
            onClick={() => handlers.onAccess(index, row)}
            title={accessLabel}
            aria-label={t(columnsPortalsKey('configureAccessNamed')).replace('{label}', accessLabel)}
            className="inline-flex items-center gap-1.5 text-start text-cyan-600 underline-offset-2 hover:text-cyan-700 hover:underline"
          >
            <AccessControlActionIcon />
            <code className="text-xs text-cyan-700">{accessLabel}</code>
          </NativeButton>
        );
      },
    },
    {
      id: 'enabled',
      label: t(columnCommonKey('enabled')),
      width: 72,
      cellClassName: 'text-center',
      headerClassName: 'text-center [&>div]:justify-center',
      sort: false,
      filter: false,
      card: { role: 'field', label: t(columnCommonKey('enabled')) },
      renderCell: (row) => (
        <div className="flex justify-center">
          {renderBooleanIcon(row.enabled)}
        </div>
      ),
    },
    {
      id: 'actions',
      label: '',
      width: gridActionsColumnWidthForOverlayLastColumn(3),
      sort: false,
      filter: false,
      layout: { hideable: false, resizable: false, pinned: 'right' },
      card: { role: 'actions' },
      renderCell: (row) => (
        <AppGridRowActions actions={portalRowActions(row, handlers, t)} align="end" />
      ),
    },
  ];
}

