import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Shield, UserPlus, X } from 'lucide-react';
import { useRolesListQuery } from '../../../shared/api/queries/roles';
import {
  AppButton,
  AppSearchBox,
  CreateEditModalShell,
  QueryErrorPanel,
} from '../../../shared/ui';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { cn } from '../../../lib/utils';
import { PickerSelectRow } from '../../../shared/ui/PickerSelectRow';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type OrgGeoRolePickerDialogProps = {
  open: boolean;
  excludedRoleNames: ReadonlySet<string>;
  busy?: boolean;
  onClose: () => void;
  onAdd: (roleNames: string[]) => Promise<void>;
};

export const OrgGeoRolePickerDialog: React.FC<OrgGeoRolePickerDialogProps> = ({
  open,
  excludedRoleNames,
  busy = false,
  onClose,
  onAdd,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const rolesQuery = useRolesListQuery();
  const [search, setSearch] = useState('');
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setSelectedNames(new Set());
    setError(null);
  }, [open]);

  const filteredRoles = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (rolesQuery.data ?? [])
      .filter((role) => !excludedRoleNames.has(role.name))
      .filter((role) => {
        if (!needle) return true;
        return [role.name, role.note || ''].join(' ').toLowerCase().includes(needle);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [excludedRoleNames, rolesQuery.data, search]);

  if (!open) return null;

  const selectedCount = selectedNames.size;

  const toggle = (name: string) => {
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleAdd = async () => {
    if (selectedCount === 0 || busy) return;
    setError(null);
    try {
      await onAdd(Array.from(selectedNames));
      onClose();
    } catch (err) {
      setError(formatDeleteErrorMessage(err, t, 'orgGeo.picker.addRolesFailed'));
    }
  };

  return (
    <CreateEditModalShell
      size="lg"
      ariaLabel={t('orgGeo.picker.addRoles')}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <Shield className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          <span className="truncate">{t('orgGeo.picker.addRoles')}</span>
        </span>
      )}
      subtitle={<span className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('orgGeo.picker.rolesHint')}</span>}
      onClose={busy ? () => undefined : onClose}
      closeOnEscape={!busy}
      shellClassName="flex flex-col overflow-hidden"
      bodyOuterClassName="flex min-h-0 flex-1 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !p-0"
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={busy} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={busy || selectedCount === 0}
            onClick={() => void handleAdd()}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" />
            )}
            {busy
              ? t('orgGeo.picker.adding')
              : selectedCount > 0
                ? interpolateOperationsTemplate(t('orgGeo.picker.addCount'), { count: selectedCount.toLocaleString(locale) })
                : t('orgGeo.picker.add')}
          </AppButton>
        </>
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className={cn('shrink-0 space-y-2 border-b px-[15px] py-3', BORDER_DEFAULT_CLASS)}>
          <AppSearchBox
            value={search}
            onChange={setSearch}
            placeholder={t('orgGeo.picker.searchRolesPlaceholder')}
            ariaLabel={t('orgGeo.picker.searchRoles')}
          />
          {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {rolesQuery.isLoading ? (
            <div className={cn('flex h-full min-h-[12rem] items-center justify-center gap-2 text-sm', TEXT_MUTED_CLASS)}>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('orgGeo.members.loadingRoles')}
            </div>
          ) : rolesQuery.isError ? (
            <QueryErrorPanel
              message={t('orgGeo.members.loadRolesFailed')}
              onRetry={() => { void rolesQuery.refetch(); }}
              isRetrying={rolesQuery.isFetching}
            />
          ) : filteredRoles.length === 0 ? (
            <div className={cn('flex h-full min-h-[12rem] items-center justify-center px-4 text-sm', TEXT_MUTED_CLASS)}>
              {t(search.trim() ? 'orgGeo.picker.noMatches' : 'orgGeo.picker.noRoles')}
            </div>
          ) : (
            <ul className={cn('divide-y', DIVIDE_SUBTLE_CLASS)}>
              {filteredRoles.map((role) => {
                const selected = selectedNames.has(role.name);
                return (
                  <li key={role.name}>
                    <PickerSelectRow
                      selected={selected}
                      disabled={busy}
                      label={role.name}
                      onToggle={() => toggle(role.name)}
                      className="px-[15px]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate text-sm font-semibold', TEXT_STRONG_CLASS)}>
                          <bdi>{role.name}</bdi>
                        </span>
                        {role.note ? (
                          <span className={cn('mt-0.5 block truncate text-xs', TEXT_MUTED_CLASS)}>
                            <bdi>{role.note}</bdi>
                          </span>
                        ) : null}
                      </span>
                    </PickerSelectRow>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </CreateEditModalShell>
  );
};
