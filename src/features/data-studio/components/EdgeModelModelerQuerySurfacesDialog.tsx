import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, Layers, Loader2, Save, Shield, SlidersHorizontal, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import type {
  ColumnFilterRole,
  EdgeModelDefinition,
  QueryPresetDefinition,
  QuerySurfaceGrant,
} from '../../../shared/api/contracts/data-api';
import {
  emptyQuerySurfacesDocument,
  parseQuerySurfacesDocument,
  QUERY_SURFACES_EXTENSION_KEY,
} from '../../../shared/api/contracts/data-api';
import type { RoleRecord } from '../../../shared/api/contracts/roles/types';
import { useRolesListQuery } from '../../../shared/api/queries/roles';
import {
  useQuerySurfaceBindingQuery,
  useSaveQuerySurfaceBindingMutation,
} from '../../../shared/api/queries/query-surface-bindings';
import {
  useEdgeModelStudioMetaQuery,
  useUpsertEdgeModelStudioMetaMutation,
} from '../../../shared/api/queries/data-api';
import { useQuerySurfaceRuntimeQuery } from '../../../shared/api/queries/query-surfaces';
import {
  AppButton,
  CreateEditModalShell,
  FormSection,
  QueryErrorPanel,
  SectionEmptyState,
  UiOptionCardGroup,
} from '../../../shared/ui';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { cn } from '../../../lib/utils';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { MODELER_CAPTION_CLASS } from '../../../shared/data-studio/modelerChipStyles';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';
import { QuerySurfaceDefinitionsPanel } from './QuerySurfaceDefinitionsPanel';
import {
  QuerySurfaceRoleGrantMatrix,
  type QuerySurfaceGrantRow,
} from './QuerySurfaceRoleGrantMatrix';
import { formatActionError } from '../lib/dialogMessage';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';

type QuerySurfacesDialogTab = 'definitions' | 'access' | 'record-scope';

type EdgeModelModelerQuerySurfacesDialogProps = {
  open: boolean;
  onClose: () => void;
  model: EdgeModelDefinition;
  policyCount?: number;
  columnFilterRoles: Record<string, ColumnFilterRole>;
  onUpdateColumnFilterRole: (columnName: string, filterRole: ColumnFilterRole) => void;
  onOpenRecordPolicies?: () => void;
};

const roleGrant = (
  binding: Record<string, QuerySurfaceGrant>,
  key: string,
): QuerySurfaceGrant => binding[key] ?? { mode: 'public' };

const toggleRole = (
  grant: QuerySurfaceGrant,
  roleName: string,
  checked: boolean,
): QuerySurfaceGrant => {
  const roleIds = new Set((grant.roleIds ?? []).map((id) => id.toUpperCase()));
  if (checked) {
    roleIds.add(roleName.toUpperCase());
  } else {
    roleIds.delete(roleName.toUpperCase());
  }
  const next = [...roleIds];
  if (next.length === 0) {
    return { mode: 'public' };
  }
  return { mode: 'roles', roleIds: next };
};

const TAB_OPTIONS = [
  {
    value: 'definitions' as const,
    titleKey: 'dataStudio.listAccess.tab.definitions',
    descriptionKey: 'dataStudio.listAccess.tab.definitionsHint',
    icon: SlidersHorizontal,
  },
  {
    value: 'access' as const,
    titleKey: 'dataStudio.listAccess.tab.access',
    descriptionKey: 'dataStudio.listAccess.tab.accessHint',
    icon: KeyRound,
  },
  {
    value: 'record-scope' as const,
    titleKey: 'dataStudio.listAccess.tab.recordScope',
    descriptionKey: 'dataStudio.listAccess.tab.recordScopeHint',
    icon: Shield,
  },
];

export const EdgeModelModelerQuerySurfacesDialog: React.FC<EdgeModelModelerQuerySurfacesDialogProps> = ({
  open,
  onClose,
  model,
  columnFilterRoles,
  onUpdateColumnFilterRole,
  policyCount = 0,
  onOpenRecordPolicies,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const isPhone = useViewportTier() === 'phone';
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isEditingPreset, setIsEditingPreset] = useState(false);
  const [activeTab, setActiveTab] = useState<QuerySurfacesDialogTab>('definitions');
  const metaQuery = useEdgeModelStudioMetaQuery(model.id);
  const bindingQuery = useQuerySurfaceBindingQuery(model.id, open);
  const saveBindingMutation = useSaveQuerySurfaceBindingMutation();
  const upsertMetaMutation = useUpsertEdgeModelStudioMetaMutation();
  const rolesQuery = useRolesListQuery();
  const runtimeQuery = useQuerySurfaceRuntimeQuery(open ? model.id : undefined);

  const persistedPresets = useMemo(() => {
    const doc = parseQuerySurfacesDocument(metaQuery.data?.extensions);
    return doc?.presets ?? [];
  }, [metaQuery.data?.extensions]);

  const [draftPresets, setDraftPresets] = useState<QueryPresetDefinition[]>([]);
  const [presetGrants, setPresetGrants] = useState<Record<string, QuerySurfaceGrant>>({});
  const [columnGrants, setColumnGrants] = useState<Record<string, QuerySurfaceGrant>>({});

  useEffect(() => {
    if (!open) {
      return;
    }
    setDraftPresets(persistedPresets);
    setActiveTab('definitions');
    setSaveError(null);
  }, [open, persistedPresets]);

  useEffect(() => {
    if (!open || !bindingQuery.data) {
      return;
    }
    setPresetGrants(bindingQuery.data.presetGrants ?? {});
    setColumnGrants(bindingQuery.data.columnWhereGrants ?? {});
  }, [bindingQuery.data, open]);

  const presetsDirty = useMemo(
    () => JSON.stringify(draftPresets) !== JSON.stringify(persistedPresets),
    [draftPresets, persistedPresets],
  );

  const restrictedColumns = useMemo(
    () => (metaQuery.data?.columnMeta ?? []).filter((column) => {
      const role = columnFilterRoles[column.columnName] ?? column.filterRole;
      return role === 'restricted';
    }),
    [columnFilterRoles, metaQuery.data?.columnMeta],
  );

  const restrictedPresets = useMemo(
    () => draftPresets.filter((preset) => preset.visibility === 'restricted'),
    [draftPresets],
  );

  const roleOptions = useMemo(
    () => ((rolesQuery.data as RoleRecord[] | undefined) ?? []).map((role) => ({
      name: role.name?.trim() || String(role.id),
      note: role.note,
    })),
    [rolesQuery.data],
  );

  const grantRows = useMemo((): QuerySurfaceGrantRow[] => {
    const presetRows: QuerySurfaceGrantRow[] = restrictedPresets.map((preset) => ({
      key: `preset:${preset.id}`,
      kind: 'preset',
      title: preset.label,
      detail: preset.id,
    }));
    const columnRows: QuerySurfaceGrantRow[] = restrictedColumns.map((column) => ({
      key: `column:${column.columnName}`,
      kind: 'column',
      title: column.displayLabel?.trim() || column.columnName,
      detail: column.columnName,
    }));
    return [...presetRows, ...columnRows];
  }, [restrictedColumns, restrictedPresets]);

  const getMatrixGrant = (rowKey: string): QuerySurfaceGrant => {
    if (rowKey.startsWith('preset:')) {
      return roleGrant(presetGrants, rowKey.slice('preset:'.length));
    }
    if (rowKey.startsWith('column:')) {
      return roleGrant(columnGrants, rowKey.slice('column:'.length));
    }
    return { mode: 'public' };
  };

  const setMatrixGrant = (rowKey: string, grant: QuerySurfaceGrant) => {
    if (rowKey.startsWith('preset:')) {
      const id = rowKey.slice('preset:'.length);
      setPresetGrants((current) => ({ ...current, [id]: grant }));
      return;
    }
    if (rowKey.startsWith('column:')) {
      const columnName = rowKey.slice('column:'.length);
      setColumnGrants((current) => ({ ...current, [columnName]: grant }));
    }
  };

  const handleMatrixToggle = (rowKey: string, roleName: string, checked: boolean) => {
    const grant = getMatrixGrant(rowKey);
    setMatrixGrant(rowKey, toggleRole(grant, roleName, checked));
  };

  const showAccessSection = grantRows.length > 0;
  const whereFields = runtimeQuery.data?.listWhereFields ?? [];

  const needsGrants = showAccessSection;
  // Saving writes the whole document back, so it stays blocked until the current one is loaded.
  const loadQueries = needsGrants ? [metaQuery, bindingQuery] : [metaQuery];
  const failedQuery = loadQueries.find((query) => query.isError) ?? null;
  const isLoaded = loadQueries.every((query) => query.isSuccess);
  const canSave = isLoaded && !failedQuery && !isSaving;

  const handleSave = async () => {
    if (!canSave) {
      return;
    }
    setSaveError(null);
    setIsSaving(true);
    try {
      if (presetsDirty) {
        const extensions = {
          ...(metaQuery.data?.extensions ?? {}),
          [QUERY_SURFACES_EXTENSION_KEY]: {
            ...emptyQuerySurfacesDocument(),
            presets: draftPresets,
          },
        };
        await upsertMetaMutation.mutateAsync({
          modelId: model.id,
          patch: { extensions },
        });
      }
      if (needsGrants) {
        await saveBindingMutation.mutateAsync({
          edgeModelId: model.id,
          presetGrants,
          columnWhereGrants: columnGrants,
        });
      }
      onClose();
    } catch (error) {
      setSaveError(formatActionError(error, t, 'dataStudio.listAccess.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  if (!open) {
    return null;
  }

  const title = t('dataStudio.modeler.listAccess');
  const closeDialog = isSaving ? ignoreClose : onClose;

  const renderDefinitions = () => (
    <QuerySurfaceDefinitionsPanel
      model={model}
      presets={draftPresets}
      onPresetsChange={setDraftPresets}
      columnFilterRoles={columnFilterRoles}
      onUpdateColumnFilterRole={onUpdateColumnFilterRole}
      whereFields={whereFields}
      onEditingChange={setIsEditingPreset}
    />
  );

  const renderRecordScope = () => (
    <FormSection title={t('dataStudio.listAccess.recordScope.title')}>
      <div className="flex flex-col items-start gap-3">
        <p className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.recordScope.hint')}</p>
        <AppButton
          type="button"
          intent="secondary"
          size="sm"
          onClick={() => {
            onClose();
            onOpenRecordPolicies?.();
          }}
        >
          <Shield className="h-3.5 w-3.5" />
          {t('dataStudio.listAccess.recordScope.open')}
        </AppButton>
      </div>
    </FormSection>
  );

  const renderAccess = () => {
    if (rolesQuery.isError) {
      return (
        <QueryErrorPanel
          message={formatActionError(rolesQuery.error, t, 'dataStudio.listAccess.rolesFailed')}
          onRetry={() => { void rolesQuery.refetch(); }}
          isRetrying={rolesQuery.isFetching}
        />
      );
    }
    if (!showAccessSection) {
      return <SectionEmptyState>{t('dataStudio.listAccess.access.empty')}</SectionEmptyState>;
    }
    if (rolesQuery.isLoading) {
      return <p role="status" className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.loading')}</p>;
    }
    return (
      <FormSection
        title={t('dataStudio.listAccess.access.title')}
      >
        {roleOptions.length === 0 ? (
          <SectionEmptyState>{t('dataStudio.listAccess.access.noRoles')}</SectionEmptyState>
        ) : (
          <QuerySurfaceRoleGrantMatrix
            rows={grantRows}
            roles={roleOptions}
            getGrant={getMatrixGrant}
            onToggle={handleMatrixToggle}
            onSetRowRoles={setMatrixGrant}
          />
        )}
      </FormSection>
    );
  };

  return (
    <CreateEditModalShell
      ariaLabel={title}
      onClose={closeDialog}
      onBackdropClick={closeDialog}
      closeOnEscape={!isSaving && !isEditingPreset}
      showCloseButton={!isSaving}
      title={<DialogHeaderTitle icon={Layers} title={title} name={model.objectName} />}
      size="maximized"
      shellClassName={`flex min-h-0 flex-col overflow-hidden ${CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}`}
      // The access table keeps its natural height and the dialog body scrolls; the other tabs fill the body.
      bodyClassName={activeTab === 'access' ? 'flex shrink-0 flex-col' : 'flex min-h-0 flex-col'}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isSaving} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={!canSave} onClick={() => { void handleSave(); }}>
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {t(isSaving ? 'actions.saving' : 'actions.save')}
          </AppButton>
        </>
      )}
    >
      <div className={cn('flex flex-1 flex-col gap-4', activeTab !== 'access' && 'min-h-0')}>
        <UiOptionCardGroup
          value={activeTab}
          onChange={(value) => setActiveTab(value as QuerySurfacesDialogTab)}
          options={TAB_OPTIONS.map((option) => ({
            value: option.value,
            icon: option.icon,
            title: option.value === 'record-scope' && policyCount > 0
              ? interpolateOperationsTemplate(
                t('dataStudio.listAccess.tab.recordScopeCount'),
                { count: policyCount.toLocaleString(locale) },
              )
              : t(option.titleKey),
            description: t(option.descriptionKey),
          }))}
          columns={isPhone ? 1 : 3}
          ariaLabel={title}
        />

        {saveError ? <DialogErrorText>{saveError}</DialogErrorText> : null}

        {failedQuery ? (
          <QueryErrorPanel
            message={formatActionError(failedQuery.error, t, 'dataStudio.listAccess.loadFailed')}
            onRetry={() => {
              void metaQuery.refetch();
              void bindingQuery.refetch();
            }}
            isRetrying={failedQuery.isFetching}
          />
        ) : !isLoaded ? (
          <p role="status" className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.loading')}</p>
        ) : (
          <>
            {activeTab === 'definitions' ? renderDefinitions() : null}
            {activeTab === 'access' ? renderAccess() : null}
            {activeTab === 'record-scope' ? renderRecordScope() : null}
          </>
        )}
      </div>
    </CreateEditModalShell>
  );
};
