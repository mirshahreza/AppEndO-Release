import React, { useEffect, useMemo, useState } from 'react';
import { Check, Globe, ListFilter, Loader2, Plus, UserCheck, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { FunctionAccessControl, FunctionAccessMode, FunctionAccessListField } from '../api/contracts/server-functions/accessControl';
import {
  addFunctionAccessListEntry,
  normalizeFunctionAccessControl,
  removeFunctionAccessListEntry,
} from '../api/contracts/server-functions/accessControl';
import { formatDeleteErrorMessage } from '../api/mutationErrorMessage';
import { useRolesListQuery } from '../api/queries/roles';
import { useUsersListQuery } from '../api/queries/users';
import { cn } from '../../lib/utils';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { AccessControlActionIcon } from './accessControlAction';
import { AccessEntityPickerDialog } from './AccessEntityPickerDialog';
import { AppButton } from './AppButton';
import { CreateEditModalShell } from './CreateEditModalShell';
import { QueryErrorPanel } from './QueryErrorPanel';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from './surfaceClasses';
import { UiOptionCardGroup, type UiOptionCardIcon } from './UiOptionCardGroup';
import { TEXT_MUTED_CLASS } from './neutralTones';

const ACCESS_MODE_OPTIONS: Array<{
  value: FunctionAccessMode;
  titleKey: string;
  descriptionKey: string;
  icon: UiOptionCardIcon;
}> = [
  {
    value: 'public',
    titleKey: 'accessControl.mode.public',
    descriptionKey: 'accessControl.mode.public.description',
    icon: Globe,
  },
  {
    value: 'authenticated',
    titleKey: 'accessControl.mode.authenticated',
    descriptionKey: 'accessControl.mode.authenticated.description',
    icon: UserCheck,
  },
  {
    value: 'specific',
    titleKey: 'accessControl.mode.specific',
    descriptionKey: 'accessControl.mode.specific.description',
    icon: ListFilter,
  },
];

type AccessColumnConfig = {
  field: FunctionAccessListField;
  titleKey: string;
  tone: 'allow' | 'deny';
  pickerTitleKey: string;
  emptyMessageKey: string;
};

const ACCESS_COLUMNS: AccessColumnConfig[] = [
  {
    field: 'allowRoles',
    titleKey: 'accessControl.column.allowRoles',
    tone: 'allow',
    pickerTitleKey: 'accessControl.add.allowRoles',
    emptyMessageKey: 'accessControl.noRoles',
  },
  {
    field: 'allowUsers',
    titleKey: 'accessControl.column.allowUsers',
    tone: 'allow',
    pickerTitleKey: 'accessControl.add.allowUsers',
    emptyMessageKey: 'accessControl.noUsers',
  },
  {
    field: 'denyRoles',
    titleKey: 'accessControl.column.denyRoles',
    tone: 'deny',
    pickerTitleKey: 'accessControl.add.denyRoles',
    emptyMessageKey: 'accessControl.noRoles',
  },
  {
    field: 'denyUsers',
    titleKey: 'accessControl.column.denyUsers',
    tone: 'deny',
    pickerTitleKey: 'accessControl.add.denyUsers',
    emptyMessageKey: 'accessControl.noUsers',
  },
];

export type AccessControlModalProps = {
  open: boolean;
  titlePath: string;
  accessControl: FunctionAccessControl;
  disabled?: boolean;
  isSaving?: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: () => void | Promise<void>;
  onChange: (accessControl: FunctionAccessControl) => void;
};

export const AccessControlModal: React.FC<AccessControlModalProps> = ({
  open,
  titlePath,
  accessControl,
  disabled = false,
  isSaving = false,
  error = null,
  onClose,
  onSave,
  onChange,
}) => {
  const t = useOptionalCultureT();
  const rolesQuery = useRolesListQuery();
  const usersQuery = useUsersListQuery({});
  const [activePicker, setActivePicker] = useState<FunctionAccessListField | null>(null);

  useEffect(() => {
    if (!open) {
      setActivePicker(null);
    }
  }, [open]);

  const normalized = normalizeFunctionAccessControl(accessControl);
  const mode = normalized.accessMode ?? 'authenticated';
  const isSpecific = mode === 'specific';
  const userItems = usersQuery.data?.items ?? [];

  const rolePickerItems = useMemo(
    () => (rolesQuery.data ?? [])
      .map((role) => role.name.trim())
      .filter(Boolean)
      .sort((left, right) => left.localeCompare(right))
      .map((name) => ({
        value: name.toUpperCase(),
        label: name,
      })),
    [rolesQuery.data],
  );

  const userPickerItems = useMemo(
    () => userItems
      .map((user) => {
        const value = String(user.id);
        const label = user.username?.trim() || user.email?.trim() || interpolateOperationsTemplate(t('accessControl.userFallback'), { id: user.id });
        const detail = user.email?.trim() && user.username?.trim() ? user.email.trim() : undefined;
        return { value, label, detail };
      })
      .filter((item) => item.value)
      .sort((left, right) => left.label.localeCompare(right.label)),
    [t, userItems],
  );

  const userLabels = useMemo(
    () => new Map<string, string>(userPickerItems.map(({ value, label }: { value: string; label: string }) => [value, label])),
    [userPickerItems],
  );
  const entryLabel = (field: FunctionAccessListField, item: string): string => (
    field.endsWith('Users') ? userLabels.get(item) ?? item : item
  );

  const updateMode = (nextMode: FunctionAccessMode) => {
    onChange(normalizeFunctionAccessControl({
      ...accessControl,
      accessMode: nextMode,
    }));
  };

  const addListItem = (field: FunctionAccessListField, rawValue: string) => {
    onChange(addFunctionAccessListEntry(accessControl, field, rawValue));
  };

  const removeListItem = (field: FunctionAccessListField, index: number) => {
    onChange(removeFunctionAccessListEntry(accessControl, field, index));
  };

  const activeColumn = ACCESS_COLUMNS.find((column) => column.field === activePicker) ?? null;
  const activePickerItems = activePicker?.endsWith('Roles') ? rolePickerItems : userPickerItems;
  const activeExcludedValues = useMemo(() => {
    if (!activePicker) {
      return new Set<string>();
    }
    return new Set(normalized[activePicker] || []);
  }, [activePicker, normalized]);

  if (!open) {
    return null;
  }

  const dialogTitle = `${t('accessControl.title')} — ${titlePath}`;
  const rolesError = rolesQuery.isError
    ? formatDeleteErrorMessage(rolesQuery.error, t, 'accessControl.rolesLoadFailed')
    : null;
  const usersError = usersQuery.isError
    ? formatDeleteErrorMessage(usersQuery.error, t, 'accessControl.usersLoadFailed')
    : null;
  const lookupsError = rolesError ?? usersError;
  // Without both lists an edit could drop or miss an entry, so nothing is editable until they load.
  const editingBlocked = disabled || isSaving || lookupsError !== null || rolesQuery.isLoading || usersQuery.isLoading;
  const accessModeHeader = (
    <UiOptionCardGroup
      value={mode}
      onChange={(value) => updateMode(value as FunctionAccessMode)}
      disabled={editingBlocked}
      ariaLabel={t('accessControl.modeLabel')}
      columns={3}
      density="compact"
      className="w-full"
      options={ACCESS_MODE_OPTIONS.map((option) => ({
        value: option.value,
        title: t(option.titleKey),
        description: t(option.descriptionKey),
        icon: option.icon,
      }))}
    />
  );

  return (
    <>
      <CreateEditModalShell
        title={(
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-cyan-200 bg-cyan-50 text-cyan-600">
              <AccessControlActionIcon className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0 truncate">
              {t('accessControl.title')}
              {' — '}
              <bdi>{titlePath}</bdi>
            </span>
          </span>
        )}
        ariaLabel={dialogTitle}
        subtitle={accessModeHeader}
        size="maximized"
        headerClassName="!bg-slate-50/80 ![background-image:none]"
        subtitleClassName="!overflow-visible !text-inherit"
        shellClassName={cn('flex min-h-0 flex-col overflow-hidden', CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS)}
        bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0 !p-0"
        footerClassName="!mt-0"
        onClose={onClose}
        onBackdropClick={onClose}
        closeDisabled={isSaving}
        footer={(
          <>
            <AppButton intent="cancel" size="sm" onClick={onClose} disabled={isSaving}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton
              intent="primary"
              size="sm"
              disabled={editingBlocked}
              onClick={() => void onSave()}
            >
              {isSaving
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                : <Check className="h-3.5 w-3.5" aria-hidden />}
              {isSaving ? t('actions.saving') : t('accessControl.save')}
            </AppButton>
          </>
        )}
      >
        <div className="flex h-full min-h-0 flex-col bg-white">
          {error ? (
            <div className="shrink-0 p-[15px] pb-0">
              <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p>
            </div>
          ) : null}

          {lookupsError ? (
            <div className="shrink-0 p-[15px] pb-0">
              <QueryErrorPanel
                className="h-auto py-3"
                message={rolesError && usersError ? t('accessControl.listsLoadFailed') : lookupsError}
                isRetrying={rolesQuery.isFetching || usersQuery.isFetching}
                onRetry={() => {
                  if (rolesQuery.isError) void rolesQuery.refetch();
                  if (usersQuery.isError) void usersQuery.refetch();
                }}
              />
            </div>
          ) : null}

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto p-[15px] sm:grid-cols-2 lg:grid-cols-4">
          {ACCESS_COLUMNS.map((column) => {
            const items = normalized[column.field] || [];
            // Signed-in mode is open to all but the denied, so only its deny lists are editable.
            const columnActive = isSpecific || (mode === 'authenticated' && column.tone === 'deny');
            const columnDisabled = editingBlocked || !columnActive;
            return (
              <div
                key={column.field}
                className={cn(
                  'flex min-h-36 flex-col rounded-lg border bg-white',
                  column.tone === 'allow' ? 'border-emerald-200' : 'border-rose-200',
                  columnDisabled && 'opacity-60',
                )}
              >
                <div className={cn(
                  'flex min-h-9 shrink-0 items-center justify-between border-b px-3',
                  column.tone === 'allow'
                    ? 'border-emerald-100 bg-emerald-50/70'
                    : 'border-rose-100 bg-rose-50/70',
                )}
                >
                  <span className={cn(
                    'text-xs font-semibold',
                    column.tone === 'allow' ? 'text-emerald-800' : 'text-rose-800',
                  )}
                  >
                    {t(column.titleKey)}
                  </span>
                  <AppButton
                    type="button"
                    intent="secondary"
                    size="icon-sm"
                    aria-label={t(column.pickerTitleKey)}
                    title={t(column.pickerTitleKey)}
                    disabled={columnDisabled}
                    onClick={() => setActivePicker(column.field)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </AppButton>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  {items.length === 0 ? (
                    <p className={cn('px-1 py-2 text-xs', TEXT_MUTED_CLASS)}>
                      {t(columnActive ? 'accessControl.noEntries' : 'accessControl.selectSpecific')}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {items.map((item, index) => (
                        <div
                          key={`${column.field}-${item}-${index}`}
                          className={cn(
                            'flex items-center justify-between rounded border px-2 py-1.5 font-mono text-xs',
                            column.tone === 'allow'
                              ? 'border-emerald-100 bg-emerald-50 text-emerald-800'
                              : 'border-rose-100 bg-rose-50 text-rose-800',
                          )}
                        >
                          <bdi className="min-w-0 truncate">{entryLabel(column.field, item)}</bdi>
                          {!columnDisabled ? (
                            <button
                              type="button"
                              aria-label={interpolateOperationsTemplate(t('accessControl.remove'), { name: entryLabel(column.field, item) })}
                              className={cn(
                                'ms-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded',
                                column.tone === 'allow'
                                  ? 'text-emerald-500 hover:bg-emerald-100 hover:text-emerald-800'
                                  : 'text-rose-500 hover:bg-rose-100 hover:text-rose-800',
                              )}
                              onClick={() => removeListItem(column.field, index)}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      </CreateEditModalShell>

      {activeColumn ? (
        <AccessEntityPickerDialog
          open
          title={t(activeColumn.pickerTitleKey)}
          items={activePickerItems}
          excludedValues={activeExcludedValues}
          isLoading={activePicker?.endsWith('Roles') ? rolesQuery.isLoading : usersQuery.isLoading}
          emptyMessage={t(activeColumn.emptyMessageKey)}
          loadError={activePicker?.endsWith('Roles') ? rolesError : usersError}
          onRetry={() => { void (activePicker?.endsWith('Roles') ? rolesQuery.refetch() : usersQuery.refetch()); }}
          onClose={() => setActivePicker(null)}
          onSelect={(value) => addListItem(activeColumn.field, value)}
        />
      ) : null}
    </>
  );
};