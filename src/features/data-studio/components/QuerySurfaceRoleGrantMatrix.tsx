import React, { useMemo, useState } from 'react';
import { CheckCheck, Eraser, Info } from 'lucide-react';
import type { QuerySurfaceGrant } from '../../../shared/api/contracts/data-api';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { AppButton, SectionEmptyState, ToolbarSearchInput, UiCheckbox } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';
import { MODELER_CAPTION_CLASS } from '../../../shared/data-studio/modelerChipStyles';

export type QuerySurfaceGrantRow = {
  key: string;
  kind: 'preset' | 'column';
  title: string;
  detail?: string;
};

type QuerySurfaceRoleGrantMatrixProps = {
  rows: readonly QuerySurfaceGrantRow[];
  roles: readonly { name: string; note?: string | null }[];
  getGrant: (rowKey: string) => QuerySurfaceGrant;
  onToggle: (rowKey: string, roleName: string, checked: boolean) => void;
  onSetRowRoles: (rowKey: string, grant: QuerySurfaceGrant) => void;
  className?: string;
};

const grantIncludesRole = (grant: QuerySurfaceGrant, roleName: string): boolean => (
  grant.mode === 'roles'
  && (grant.roleIds ?? []).some((id) => id.toUpperCase() === roleName.toUpperCase())
);

const grantForRoleNames = (roleNames: readonly string[]): QuerySurfaceGrant => {
  const ids = roleNames.map((name) => name.trim()).filter(Boolean);
  if (ids.length === 0) {
    return { mode: 'public' };
  }
  return { mode: 'roles', roleIds: [...new Set(ids.map((id) => id.toUpperCase()))] };
};

const KIND_BADGE: Record<QuerySurfaceGrantRow['kind'], { labelKey: string; className: string }> = {
  preset: { labelKey: 'dataStudio.listAccess.matrix.kindPreset', className: 'text-indigo-700' },
  column: { labelKey: 'dataStudio.listAccess.matrix.kindColumn', className: TEXT_SECONDARY_CLASS },
};

export const QuerySurfaceRoleGrantMatrix: React.FC<QuerySurfaceRoleGrantMatrixProps> = ({
  rows,
  roles,
  getGrant,
  onToggle,
  onSetRowRoles,
  className,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const isPhone = useViewportTier() === 'phone';
  const [roleSearch, setRoleSearch] = useState('');

  const sortedRoles = useMemo(
    () => [...roles].sort((a, b) => a.name.localeCompare(b.name)),
    [roles],
  );

  const visibleRoles = useMemo(() => {
    const needle = roleSearch.trim().toLowerCase();
    if (!needle) {
      return sortedRoles;
    }
    return sortedRoles.filter((role) => (
      role.name.toLowerCase().includes(needle)
      || (role.note?.trim().toLowerCase().includes(needle) ?? false)
    ));
  }, [roleSearch, sortedRoles]);

  if (rows.length === 0) {
    return null;
  }

  const renderRowTitle = (row: QuerySurfaceGrantRow) => {
    const badge = KIND_BADGE[row.kind];
    return (
      <>
        <span className={cn('block text-xs font-normal', badge.className)}>
          {t(badge.labelKey)}
        </span>
        <span className={cn('block break-words text-sm font-semibold leading-snug', TEXT_STRONG_CLASS)}>
          <bdi>{row.title}</bdi>
        </span>
        {row.detail ? (
          <span className={cn('mt-0.5 block truncate font-mono text-xs font-normal', TEXT_MUTED_CLASS)} title={row.detail}>
            <bdi>{row.detail}</bdi>
          </span>
        ) : null}
      </>
    );
  };

  const renderRowActions = (row: QuerySurfaceGrantRow, layoutClassName: string) => {
    const grant = getGrant(row.key);
    const visibleRoleNames = visibleRoles.map((role) => role.name);
    const allVisibleSelected = visibleRoleNames.length > 0
      && visibleRoleNames.every((name) => grantIncludesRole(grant, name));
    const anySelected = visibleRoleNames.some((name) => grantIncludesRole(grant, name));
    return (
      <div className={cn('flex gap-1', layoutClassName)}>
        <AppButton
          type="button"
          intent="utility"
          size="sm"
          disabled={allVisibleSelected || visibleRoleNames.length === 0}
          onClick={() => {
            const merged = new Set((grant.roleIds ?? []).map((id) => id.toUpperCase()));
            for (const name of visibleRoleNames) {
              merged.add(name.toUpperCase());
            }
            onSetRowRoles(row.key, grantForRoleNames([...merged]));
          }}
        >
          <CheckCheck className="h-3.5 w-3.5" />
          {t('dataStudio.listAccess.matrix.allShown')}
        </AppButton>
        <AppButton
          type="button"
          intent="utility"
          size="sm"
          disabled={!anySelected}
          onClick={() => {
            if (visibleRoleNames.length === sortedRoles.length) {
              onSetRowRoles(row.key, { mode: 'public' });
              return;
            }
            const remaining = (grant.roleIds ?? []).filter(
              (id) => !visibleRoleNames.some((name) => name.toUpperCase() === id.toUpperCase()),
            );
            onSetRowRoles(row.key, grantForRoleNames(remaining));
          }}
        >
          <Eraser className="h-3.5 w-3.5" />
          {t('dataStudio.listAccess.matrix.clearShown')}
        </AppButton>
      </div>
    );
  };

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[12rem] flex-1 sm:max-w-md">
          <ToolbarSearchInput
            value={roleSearch}
            onChange={setRoleSearch}
            placeholder={t('dataStudio.listAccess.matrix.searchPlaceholder')}
            ariaLabel={t('dataStudio.listAccess.matrix.search')}
          />
        </div>
        <p className={MODELER_CAPTION_CLASS}>
          {interpolateOperationsTemplate(t('dataStudio.listAccess.matrix.rolesShown'), {
            count: visibleRoles.length.toLocaleString(locale),
            total: sortedRoles.length.toLocaleString(locale),
          })}
        </p>
      </div>

      {visibleRoles.length === 0 ? (
        <SectionEmptyState>{t('dataStudio.listAccess.matrix.noMatch')}</SectionEmptyState>
      ) : isPhone ? (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => {
            const grant = getGrant(row.key);
            return (
              <li key={row.key} className={cn('flex flex-col gap-2 rounded-lg border p-3', BORDER_DEFAULT_CLASS)}>
                <div className="min-w-0">{renderRowTitle(row)}</div>
                <div className="flex flex-col gap-2">
                  {visibleRoles.map((role) => (
                    <UiCheckbox
                      key={role.name}
                      size="sm"
                      checked={grantIncludesRole(grant, role.name)}
                      ariaLabel={`${row.title} — ${role.name}`}
                      onChange={(event) => onToggle(row.key, role.name, event.target.checked)}
                    >
                      <bdi className="break-words">{role.name}</bdi>
                    </UiCheckbox>
                  ))}
                </div>
                {renderRowActions(row, 'flex-wrap')}
              </li>
            );
          })}
        </ul>
      ) : (
        // As tall as its rows, up to most of the window; the header row stays in view.
        <div
          className={cn('max-h-[60vh] shrink-0 overflow-auto rounded-lg border', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}
        >
          <table className="w-full min-w-max border-collapse text-sm">
            <thead className={cn('sticky top-0 z-30', SURFACE_BG_CLASS)}>
              <tr className={cn('border-b', BORDER_DEFAULT_CLASS)}>
                <th
                  scope="col"
                  className={cn(
                    'sticky start-0 z-20 min-w-[8rem] max-w-[14rem] border-e px-3 py-2 text-start text-xs font-semibold sm:min-w-[11rem]',
                    BORDER_DEFAULT_CLASS,
                    SURFACE_BG_CLASS,
                    TEXT_SECONDARY_CLASS,
                  )}
                >
                  {t('dataStudio.listAccess.matrix.item')}
                </th>
                {visibleRoles.map((role) => (
                  <th
                    key={role.name}
                    scope="col"
                    className="min-w-[5.5rem] max-w-[8rem] px-2 py-2 text-center align-bottom"
                    title={role.note?.trim() || role.name}
                  >
                    <bdi className={cn('block truncate text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{role.name}</bdi>
                  </th>
                ))}
                <th
                  scope="col"
                  className={cn(
                    'border-s px-2 py-2 text-end text-xs font-semibold sm:sticky sm:end-0 sm:z-20',
                    BORDER_DEFAULT_CLASS,
                    SURFACE_BG_CLASS,
                    TEXT_SECONDARY_CLASS,
                  )}
                >
                  {t('dataStudio.listAccess.matrix.rowActions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const grant = getGrant(row.key);
                return (
                  <tr key={row.key} className={cn('border-b last:border-b-0', BORDER_SUBTLE_CLASS)}>
                    <th
                      scope="row"
                      className={cn(
                        'sticky start-0 z-10 max-w-[14rem] border-e px-3 py-2.5 text-start align-top',
                        BORDER_DEFAULT_CLASS,
                        SURFACE_BG_CLASS,
                      )}
                    >
                      {renderRowTitle(row)}
                    </th>
                    {visibleRoles.map((role) => {
                      const checked = grantIncludesRole(grant, role.name);
                      return (
                        <td key={`${row.key}-${role.name}`} className="px-2 py-2 text-center align-middle">
                          <div className="flex justify-center">
                            <UiCheckbox
                              checked={checked}
                              ariaLabel={`${row.title} — ${role.name}`}
                              onChange={(event) => {
                                onToggle(row.key, role.name, event.target.checked);
                              }}
                            />
                          </div>
                        </td>
                      );
                    })}
                    <td
                      className={cn(
                        'border-s px-2 py-2 text-end align-middle sm:sticky sm:end-0 sm:z-10',
                        BORDER_DEFAULT_CLASS,
                        SURFACE_BG_CLASS,
                      )}
                    >
                      {renderRowActions(row, 'flex-col items-end')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className={cn(MODELER_CAPTION_CLASS, 'flex items-start gap-1.5')}>
        <Info className={cn('mt-px h-3.5 w-3.5 shrink-0', TEXT_SUBTLE_CLASS)} aria-hidden />
        {t('dataStudio.listAccess.matrix.hint')}
      </p>
    </div>
  );
};
