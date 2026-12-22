import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Maximize2, Minimize2, Pencil, Plus, Rocket, Route, Settings2, X } from 'lucide-react';
import {
  AccessControlModal,
  AppButton,
  ChangeReasonPolicyFields,
  ChatDescriptionSection,
  CreateEditModalShell,
  FormField,
  FormSection,
  FunctionCacheConfig,
  QueryErrorPanel,
  ServerFunctionHooksModal,
  UiCheckboxChoice,
  UiInput,
  UiSelect,
  UiTabs,
} from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { cn } from '../../../lib/utils';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { EdgeApiDefinition, EdgeApiRuntimeSettings } from '../../../shared/api/contracts/data-api';
import { parseQuerySurfacesDocument } from '../../../shared/api/contracts/data-api';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  changeReasonFolderOwnerKeyForDataApi,
  changeReasonFolderOwnerKeyForDataApiDraft,
} from '../../../shared/api/queries/changeReasonFolder';
import { sanitizeLatinSlugInput } from '../../../shared/lib/latinSlug';
import {
  useCreateEdgeApiDefinitionMutation,
  useEdgeApiDefinitionsQuery,
  useEdgeModelQuery,
  useEdgeModelStudioMetaQuery,
  useEdgeModelsQuery,
  usePatchEdgeApiDefinitionMutation,
  usePublishEdgeApiDefinitionMutation,
} from '../../../shared/api/queries/data-api';
import { useServerFunctionsCatalogQuery } from '../../../shared/api/queries/server-functions';
import { useRecordPoliciesQuery } from '../../../shared/api/queries/record-policy';
import { RecordScopeOperationScopeField } from '../../../shared/ui/recordPolicy/RecordScopeOperationScopeField';
import {
  CLIENT_CONTEXT_CATALOG,
  defaultWriteClientContext,
  type ClientContextMode,
} from '../../../shared/api/contracts/client-context';
import type { DataStudioExplorerObjectRow } from '../types';
import type { RouteComposerOption } from '../lib/routeComposerTypes';
import {
  buildConfigureDataApiDefinitionPayload,
  buildConfigureDataApiOperation,
  buildConfigureDataApiPath,
  collectReservedApiNameSlugsForObject,
  createDefaultConfigureDataApiFormState,
  deriveDataApiKey,
  deriveObjectFolderSlug,
  excludeDefinitionApiNameSlugsFromReserved,
  getConfigureDataApiModelOptions,
  hydrateConfigureDataApiFormFromOperation,
  mergeOperationIntoDefinition,
  refreshConfigureDataApiFieldsForModel,
  suggestConfigureDataApiName,
  supportsConfigureDataApiInputFields,
  supportsConfigureDataApiOutputFields,
  validateConfigureDataApiName,
  type ConfigureDataApiConfigTabId,
  type ConfigureDataApiDialogMode,
  type ConfigureDataApiFormState,
  type ConfigureDataApiObjectType,
} from '../lib/configureDataApi';
import {
  composerOptionRequiresPrimaryKey,
  getInputFieldColumnsForOption,
  getOutputFieldColumnsForOption,
  METHOD_BADGE_WIDTH_CLASS,
  resolveComposerHttpMethod,
  slugifyRouteSegment,
} from '../lib/dataApiRouteMethods';
import { METHOD_THEME } from '../../../shared/server-functions/serverFunctionConstants';
import {
  edgeModelColumnsToSchemaFields,
  resolveEdgeModelPrimaryKey,
} from '../lib/dataApiWizard';
import {
  DataApiInputFieldsToggleEditor,
} from './DataApiRouteFieldsEditor';
import { DataApiOutputFieldsWithEnrichmentEditor } from './DataApiFieldEnrichmentDialog';
import { buildJoinTableOptions } from '../lib/dataApiJoinTableOptions';
import { DataApiIncludesEditor } from './DataApiIncludesEditor';
import { DataApiComputedFieldsEditor } from './DataApiComputedFieldsEditor';
import { DataApiQueryOptionsEditor } from './DataApiQueryOptionsEditor';
import { DataApiOperationTestPanel } from './DataApiOperationTestPanel';
import { formatActionError, formatDialogMessage } from '../lib/dialogMessage';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';

const CONFIGURE_API_DIALOG_SHELL_CLASS = 'flex min-h-0 flex-col overflow-hidden';
const CONFIGURE_API_DIALOG_BODY_CLASS = 'flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0 !p-0';
const CONFIGURE_API_DIALOG_COLUMNS_CLASS = 'flex h-full min-h-0 flex-1';
const CONFIGURE_API_DIALOG_SIDEBAR_CLASS = cn(
  'hidden w-64 shrink-0 flex-col gap-1 self-stretch overflow-y-auto border-e p-3 md:flex',
  BORDER_DEFAULT_CLASS,
);
/** Every tab stays readable from tablet up: the strip wraps to a second line instead of cutting the last tab. */
const CONFIGURE_API_DIALOG_TABS_CLASS = 'min-h-0 flex-1 md:[&_[role=tablist]]:!w-full md:[&_[role=tablist]]:!min-w-0 md:[&_[role=tablist]]:!flex-wrap';
const CONFIGURE_API_DIALOG_MAIN_CLASS = 'flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden';
const CONFIGURE_API_DIALOG_DATA_SCROLL_CLASS = 'min-h-0 flex-1 overflow-y-auto pe-2 pt-2';

const CONFIG_TABS: Array<{ id: ConfigureDataApiConfigTabId; labelKey: string }> = [
  { id: 'fields', labelKey: 'dataStudio.dataApi.tab.fields' },
  { id: 'relations', labelKey: 'dataStudio.dataApi.tab.relations' },
  { id: 'computed', labelKey: 'dataStudio.dataApi.tab.computed' },
  { id: 'query', labelKey: 'dataStudio.dataApi.tab.query' },
  { id: 'access', labelKey: 'dataStudio.dataApi.tab.access' },
  { id: 'runtime', labelKey: 'dataStudio.dataApi.tab.runtime' },
  { id: 'hooks', labelKey: 'dataStudio.dataApi.tab.hooks' },
  { id: 'chat', labelKey: 'chatDescription.title' },
  { id: 'test', labelKey: 'dataStudio.dataApi.tab.test' },
];

const ACCESS_MODE_LABEL_KEY = {
  public: 'dataStudio.dataApi.access.public',
  specific: 'dataStudio.dataApi.access.specific',
  authenticated: 'dataStudio.dataApi.access.authenticated',
} as const;

const CONTEXT_MODES = {
  observed: ['off', 'record'],
  claimed: ['off', 'record', 'require'],
} as const satisfies Record<string, readonly ClientContextMode[]>;

/** HTTP header names are shown as they are. */
const CONTEXT_HEADER_FIELD_IDS = new Set<string>([
  'userAgent',
  'secChUa',
  'secChUaMobile',
  'secChUaPlatform',
  'acceptLanguage',
]);

const RUNTIME_TIMEOUT_OPTIONS = [1000, 1500, 3000, 5000] as const;

type ConfigureDataApiOpenOptions = {
  initialTab?: ConfigureDataApiConfigTabId;
  openAccessModal?: boolean;
  openHooksModal?: boolean;
};

export type ConfigureDataApiTarget = {
  row: DataStudioExplorerObjectRow;
  edgeModelId: string;
  objectType: ConfigureDataApiObjectType;
  dataSourceName: string | null;
  mode?: ConfigureDataApiDialogMode;
  definitionId?: string;
  operationId?: string;
  initialTab?: ConfigureDataApiConfigTabId;
  openAccessModal?: boolean;
  openHooksModal?: boolean;
};

type ConfigureDataApiDialogProps = {
  target: ConfigureDataApiTarget | null;
  onClose: () => void;
  onPublished: (definition: EdgeApiDefinition) => void;
};

export const ConfigureDataApiDialog: React.FC<ConfigureDataApiDialogProps> = ({
  target,
  onClose,
  onPublished,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const definitionsQuery = useEdgeApiDefinitionsQuery();
  const serverFunctionsCatalogQuery = useServerFunctionsCatalogQuery(Boolean(target));
  const edgeModelQuery = useEdgeModelQuery(target?.edgeModelId ?? null);
  const studioMetaQuery = useEdgeModelStudioMetaQuery(target?.edgeModelId ?? null);
  const recordPoliciesQuery = useRecordPoliciesQuery(target?.edgeModelId, Boolean(target));
  const queryPresetOptions = useMemo(
    () => (parseQuerySurfacesDocument(studioMetaQuery.data?.extensions)?.presets ?? []).map((preset) => ({
      id: preset.id,
      label: preset.label,
    })),
    [studioMetaQuery.data?.extensions],
  );
  const edgeModelsQuery = useEdgeModelsQuery();
  const createDefinitionMutation = useCreateEdgeApiDefinitionMutation();
  const patchDefinitionMutation = usePatchEdgeApiDefinitionMutation();
  const publishDefinitionMutation = usePublishEdgeApiDefinitionMutation();

  const [form, setForm] = useState<ConfigureDataApiFormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seeded, setSeeded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [apiNameTouched, setApiNameTouched] = useState(false);
  const [activeTab, setActiveTab] = useState<ConfigureDataApiConfigTabId>('fields');
  const [isAccessModalOpen, setAccessModalOpen] = useState(false);
  const [isHooksModalOpen, setHooksModalOpen] = useState(false);

  const mode: ConfigureDataApiDialogMode = target?.mode ?? (
    target?.definitionId ? 'edit' : 'create'
  );

  const columnOptions = useMemo(
    () => (edgeModelQuery.data ? edgeModelColumnsToSchemaFields(edgeModelQuery.data) : []),
    [edgeModelQuery.data],
  );

  const resolvedPrimaryKey = useMemo(() => {
    if (edgeModelQuery.data) {
      return resolveEdgeModelPrimaryKey(edgeModelQuery.data);
    }
    return '';
  }, [edgeModelQuery.data]);

  const modelOptions = useMemo(
    () => (target ? getConfigureDataApiModelOptions(target.objectType) : []),
    [target],
  );

  const activeManagedFunctionIds = useMemo(
    () => new Set((serverFunctionsCatalogQuery.data?.functions ?? []).map((item) => item.id)),
    [serverFunctionsCatalogQuery.data],
  );

  const objectDefinitions = useMemo(() => {
    if (!target) {
      return [];
    }
    return (definitionsQuery.data ?? []).filter((item) => item.edgeModelId === target.edgeModelId);
  }, [definitionsQuery.data, target]);

  const existingApiNames = useMemo(() => {
    if (!target) {
      return [];
    }

    const folderSlug = deriveObjectFolderSlug(target.row.name);
    const routePrefix = `/api/${folderSlug}/`;
    const catalogRouteCandidates = (serverFunctionsCatalogQuery.data?.functions ?? [])
      .filter((item) => item.path.startsWith(routePrefix))
      .map((item) => ({
        path: item.path,
        engineType: item.engineType,
        metadataJson: item.metadataJson as Record<string, unknown> | null | undefined,
      }));

    return collectReservedApiNameSlugsForObject(
      target.row.name,
      target.edgeModelId,
      definitionsQuery.data ?? [],
      catalogRouteCandidates,
      { activeManagedFunctionIds },
    );
  }, [
    activeManagedFunctionIds,
    definitionsQuery.data,
    serverFunctionsCatalogQuery.data,
    target,
  ]);

  const reservationSourcesReady = (
    definitionsQuery.isSuccess && serverFunctionsCatalogQuery.isFetched
  );

  const editingDefinition = useMemo(() => {
    if (!target?.definitionId) {
      return null;
    }
    return objectDefinitions.find((item) => item.id === target.definitionId) ?? null;
  }, [objectDefinitions, target?.definitionId]);

  useEffect(() => {
    if (!target) {
      setForm(null);
      setError(null);
      setSeeded(false);
      setIsMaximized(false);
      setApiNameTouched(false);
      setActiveTab('fields');
      setAccessModalOpen(false);
      setHooksModalOpen(false);
      return;
    }

    setError(null);
    setSeeded(false);
    setApiNameTouched(mode === 'edit');
    setActiveTab(target.initialTab ?? 'fields');
    setAccessModalOpen(Boolean(target.openAccessModal));
    setHooksModalOpen(Boolean(target.openHooksModal));
    setForm(createDefaultConfigureDataApiFormState(
      target.objectType,
      columnOptions,
      resolvedPrimaryKey,
      edgeModelQuery.data,
    ));
  }, [target?.edgeModelId, target?.row.id, target?.definitionId, target?.operationId, target?.initialTab, target?.openAccessModal, target?.openHooksModal, mode]);

  useEffect(() => {
    if (!target || seeded || !edgeModelQuery.data || !form || !reservationSourcesReady) {
      return;
    }

    if (mode === 'edit') {
      // Never fall back to an empty form here: saving it would overwrite the published API.
      if (!editingDefinition) {
        return;
      }
      const operation = target.operationId
        ? editingDefinition.operations.find((item) => item.id === target.operationId)
        : editingDefinition.operations[0];

      if (operation) {
        setForm(hydrateConfigureDataApiFormFromOperation(
          editingDefinition,
          operation,
          target.row.name,
          target.objectType,
          edgeModelQuery.data,
          columnOptions,
          resolvedPrimaryKey,
        ));
        setSeeded(true);
      }
      return;
    }

    const defaultState = createDefaultConfigureDataApiFormState(
      target.objectType,
      columnOptions,
      resolvedPrimaryKey,
      edgeModelQuery.data,
    );
    setForm({
      ...defaultState,
      apiName: suggestConfigureDataApiName(defaultState.model, existingApiNames),
    });
    setSeeded(true);
  }, [
    columnOptions,
    edgeModelQuery.data,
    editingDefinition,
    existingApiNames,
    form,
    mode,
    reservationSourcesReady,
    resolvedPrimaryKey,
    seeded,
    target,
  ]);

  useEffect(() => {
    if (!target || !form || apiNameTouched || mode === 'edit') {
      return;
    }

    const suggested = suggestConfigureDataApiName(form.model, existingApiNames);
    setForm((current) => {
      if (!current || current.apiName === suggested) {
        return current;
      }
      return { ...current, apiName: suggested };
    });
  }, [apiNameTouched, existingApiNames, form, mode, target]);

  const trimmedApiName = form?.apiName.trim() ?? '';
  const matchingDefinition = useMemo(() => {
    if (!target || !trimmedApiName) {
      return editingDefinition;
    }

    const nextKey = deriveDataApiKey(target.row.name, trimmedApiName);
    return (definitionsQuery.data ?? []).find((item) => (
      item.edgeModelId === target.edgeModelId && item.key === nextKey
    )) ?? editingDefinition;
  }, [definitionsQuery.data, editingDefinition, target, trimmedApiName]);

  const apiNameReservedNames = useMemo(() => {
    if (!target || mode !== 'edit' || !editingDefinition) {
      return existingApiNames;
    }

    return excludeDefinitionApiNameSlugsFromReserved(
      target.row.name,
      editingDefinition,
      existingApiNames,
    );
  }, [editingDefinition, existingApiNames, mode, target]);

  const joinTableOptions = useMemo(
    () => buildJoinTableOptions(edgeModelQuery.data, edgeModelsQuery.data ?? []),
    [edgeModelQuery.data, edgeModelsQuery.data],
  );

  const outputColumnOptions = useMemo(() => {
    if (!target || !form) {
      return [];
    }
    return getOutputFieldColumnsForOption(form.model, target.objectType, columnOptions);
  }, [columnOptions, form, target]);

  const inputColumnOptions = useMemo(() => {
    if (!target || !form) {
      return [];
    }
    return getInputFieldColumnsForOption(
      form.model,
      target.objectType,
      columnOptions,
      resolvedPrimaryKey,
    );
  }, [columnOptions, form, resolvedPrimaryKey, target]);

  if (!target || !form) {
    return null;
  }

  const apiNameError = validateConfigureDataApiName(form.apiName, {
    reservedNames: apiNameReservedNames,
    objectName: target.row.name,
    republishingKey: mode === 'edit' ? editingDefinition?.key ?? null : matchingDefinition?.key ?? null,
  });
  const showApiNameInvalid = Boolean(seeded && apiNameError && (apiNameTouched || trimmedApiName));
  const apiRoutePrefix = `/api/${deriveObjectFolderSlug(target.row.name)}/`;
  const apiRouteSuffix = composerOptionRequiresPrimaryKey(form.model, target.objectType)
    ? `/:${slugifyRouteSegment(resolvedPrimaryKey || 'id') || 'id'}`
    : '';
  const pathPreview = buildConfigureDataApiPath(
    target.row.name,
    trimmedApiName || 'api-name',
    form.model,
    resolvedPrimaryKey || 'id',
    target.objectType,
  );

  const showOutputFields = supportsConfigureDataApiOutputFields(form.model, target.objectType);
  const showInputFields = supportsConfigureDataApiInputFields(form.model, target.objectType);
  const objectConfigured = Boolean(edgeModelQuery.data);
  const definitionLoadQueries = [edgeModelQuery, definitionsQuery];
  const failedLoadQuery = definitionLoadQueries.find((query) => query.isError) ?? null;
  const isApiMissing = mode === 'edit'
    && !seeded
    && !failedLoadQuery
    && objectConfigured
    && reservationSourcesReady;
  const allOutputSelected = outputColumnOptions.length > 0
    && outputColumnOptions.every((column) => form.outputFields.includes(column.name));
  const allInputSelected = inputColumnOptions.length > 0
    && inputColumnOptions.every((column) => form.inputFields.some((field) => field.name === column.name));
  const isReadOperation = showOutputFields;

  const canPublish = Boolean(trimmedApiName)
    && !apiNameError
    && objectConfigured
    && seeded
    && !failedLoadQuery
    && !isSubmitting;

  const handleModelChange = (model: RouteComposerOption) => {
    setForm((current) => {
      if (!current) return current;
      const next = refreshConfigureDataApiFieldsForModel(
        { ...current, model },
        target.objectType,
        columnOptions,
        resolvedPrimaryKey,
        edgeModelQuery.data,
      );

      // Keep the same operation identity when redesigning an existing API.
      if (mode === 'edit' && current.operationId) {
        next.operationId = current.operationId;
      }

      if (!apiNameTouched && mode !== 'edit') {
        next.apiName = suggestConfigureDataApiName(model, existingApiNames);
      }

      const isWrite = model === 'POST' || model === 'PUT' || model === 'PATCH' || model === 'DELETE';
      if (isWrite && (next.clientContextFields ?? []).length === 0) {
        next.clientContextFields = defaultWriteClientContext().fields;
      }
      if (!isWrite) {
        next.clientContextFields = [];
      }

      return next;
    });
  };

  const handlePublish = async () => {
    if (!canPublish) {
      return;
    }
    setError(null);

    const validationMessage = validateConfigureDataApiName(form.apiName, {
      required: true,
      reservedNames: apiNameReservedNames,
      objectName: target.row.name,
      republishingKey: mode === 'edit' ? editingDefinition?.key ?? null : matchingDefinition?.key ?? null,
    });
    if (validationMessage) {
      setError(formatDialogMessage(t, validationMessage));
      return;
    }

    if (!edgeModelQuery.data) {
      setError(t('dataStudio.dataApi.error.loadFailed'));
      return;
    }

    const operation = buildConfigureDataApiOperation(
      target.row.name,
      target.objectType,
      form,
      resolvedPrimaryKey,
      edgeModelQuery.data,
    );

    const definitionMeta = buildConfigureDataApiDefinitionPayload(target.row.name, form);
    const existingDefinition = (mode === 'edit' && editingDefinition)
      ? editingDefinition
      : (matchingDefinition
        ?? (form.definitionId
          ? objectDefinitions.find((item) => item.id === form.definitionId)
          : null));

    setIsSubmitting(true);
    try {
      let definitionId = existingDefinition?.id;

      if (definitionId && existingDefinition) {
        const updated = await patchDefinitionMutation.mutateAsync({
          definitionId,
          patch: {
            key: definitionMeta.key,
            label: definitionMeta.label,
            basePath: definitionMeta.basePath,
            operations: mergeOperationIntoDefinition(existingDefinition.operations, operation),
            accessControl: form.accessControl,
            runtime: form.runtime,
            changeReason: definitionMeta.changeReason,
          },
        });
        definitionId = updated.id;
      } else {
        const created = await createDefinitionMutation.mutateAsync({
          edgeModelId: target.edgeModelId,
          key: definitionMeta.key,
          label: definitionMeta.label,
          basePath: definitionMeta.basePath,
          operations: [operation],
        });
        definitionId = created.id;

        // Creation seeds accessControl/runtime with server-side defaults (edgeApiPublisher.ts);
        // patch immediately so whatever the user configured in the Access/Runtime/Hooks tabs
        // before the first save actually takes effect.
        await patchDefinitionMutation.mutateAsync({
          definitionId,
          patch: {
            accessControl: form.accessControl,
            runtime: form.runtime,
            changeReason: definitionMeta.changeReason,
          },
        });
      }

      const published = await publishDefinitionMutation.mutateAsync(definitionId);
      onPublished(published);
      onClose();
    } catch (publishError) {
      setError(formatActionError(publishError, t, 'dataStudio.dataApi.error.publishFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const contextHeaderBand = (
    <p className={cn('truncate text-xs', TEXT_MUTED_CLASS)}>
      {t(target.objectType === 'VIEW' ? 'dataStudio.objectKind.view' : 'dataStudio.objectKind.table')}
      {' · '}
      {target.dataSourceName ? (
        <>
          <bdi>{target.dataSourceName}</bdi>
          {' · '}
        </>
      ) : null}
      <bdi className="font-mono">{target.row.name}</bdi>
    </p>
  );

  const apiNameHeaderBand = (
    <div className="flex w-full min-w-0 flex-col">
      <FormField
        label={t('dataStudio.dataApi.name')}
        required
        hint={t('dataStudio.dataApi.nameHint')}
        className="min-w-0 overflow-visible"
      >
        <div dir="ltr" title={pathPreview}>
        <UiInput
          size="sm"
          aiAssist={false}
          autoDir={false}
          value={form.apiName}
          disabled={!seeded || isSubmitting}
          isInvalid={showApiNameInvalid}
          ariaLabel={t('dataStudio.dataApi.name')}
          errorMessage={showApiNameInvalid && apiNameError ? formatDialogMessage(t, apiNameError) : undefined}
          startContent={(
            <span className="whitespace-nowrap font-mono text-xs text-cyan-700">
              {apiRoutePrefix}
            </span>
          )}
          endContent={apiRouteSuffix ? (
            <span className="whitespace-nowrap font-mono text-xs text-cyan-700">
              {apiRouteSuffix}
            </span>
          ) : undefined}
          onChange={(event) => {
            setApiNameTouched(true);
            setForm((current) => (
              current
                ? { ...current, apiName: sanitizeLatinSlugInput(event.target.value) }
                : current
            ));
          }}
          placeholder="list-active"
        />
        </div>
      </FormField>
    </div>
  );

  const renderContextField = (entry: (typeof CLIENT_CONTEXT_CATALOG)[number]) => {
    const label = CONTEXT_HEADER_FIELD_IDS.has(entry.id)
      ? entry.label
      : t(`dataStudio.dataApi.context.${entry.source}.${entry.id}`);
    const current = (form.clientContextFields ?? []).find((field) => field.id === entry.id)?.mode ?? 'off';
    return (
      <FormField key={`${entry.source}-${entry.id}`} label={label}>
        <UiSelect
          size="sm"
          ariaLabel={label}
          value={current}
          disabled={entry.id === 'geoipCountry'}
          onChange={(event) => {
            const nextMode = String(event.target.value) as ClientContextMode;
            setForm((currentForm) => {
              if (!currentForm) return currentForm;
              const rest = (currentForm.clientContextFields ?? []).filter((field) => field.id !== entry.id);
              return {
                ...currentForm,
                clientContextFields: nextMode === 'off' ? rest : [...rest, { id: entry.id, mode: nextMode }],
              };
            });
          }}
        >
          {CONTEXT_MODES[entry.source].map((contextMode) => (
            <option key={contextMode} value={contextMode}>
              {t(`dataStudio.dataApi.contextMode.${contextMode}`)}
            </option>
          ))}
        </UiSelect>
      </FormField>
    );
  };

  const renderContextGroup = (source: 'observed' | 'claimed') => (
    <div className="flex flex-col gap-3">
      <p className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>
        {t(`dataStudio.dataApi.context.${source}Title`)}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CLIENT_CONTEXT_CATALOG.filter((entry) => entry.source === source).map(renderContextField)}
      </div>
    </div>
  );

  const renderTabContent = (tabId: ConfigureDataApiConfigTabId) => {
    switch (tabId) {
      case 'fields':
        return (
          <div className="flex min-h-0 flex-1 flex-col gap-1">
            {showOutputFields ? (
              <FormSection
                title={t('dataStudio.dataApi.outputFields')}
                className="flex min-h-48 flex-1 flex-col"
                hint={t('dataStudio.dataApi.outputHint')}
                headerExtra={(
                  <AppButton
                    type="button"
                    intent="secondary"
                    size="sm"
                    disabled={outputColumnOptions.length === 0}
                    onClick={() => setForm((current) => (
                      current
                        ? {
                          ...current,
                          outputFields: allOutputSelected
                            ? []
                            : outputColumnOptions.map((column) => column.name),
                        }
                        : current
                    ))}
                  >
                    {t(allOutputSelected ? 'dataStudio.dataApi.clearAll' : 'dataStudio.dataApi.selectAll')}
                  </AppButton>
                )}
              >
                <div className={CONFIGURE_API_DIALOG_DATA_SCROLL_CLASS}>
                  <DataApiOutputFieldsWithEnrichmentEditor
                    outputFields={form.outputFields}
                    columnOptions={outputColumnOptions}
                    enrichments={form.enrichments}
                    sourceModel={edgeModelQuery.data}
                    joinTableOptions={joinTableOptions}
                    isColumnOptionsLoading={edgeModelQuery.isLoading}
                    onChange={(outputFields) => setForm((current) => {
                      if (!current) return current;
                      const removedColumns = current.outputFields.filter((name) => !outputFields.includes(name));
                      const nextEnrichments = current.enrichments.filter((enrichment) => (
                        !removedColumns.some((columnName) => (
                          enrichment.sourceField === columnName
                          || edgeModelQuery.data?.columns.some((column) => (
                            column.name === columnName
                            && (enrichment.sourceField === column.field || enrichment.sourceField === column.name)
                          ))
                        ))
                      ));
                      return { ...current, outputFields, enrichments: nextEnrichments };
                    })}
                    onEnrichmentsChange={(enrichments) => setForm((current) => (
                      current ? { ...current, enrichments } : current
                    ))}
                  />
                </div>
              </FormSection>
            ) : null}

            {showInputFields ? (
              <FormSection
                title={t('dataStudio.dataApi.inputFields')}
                divided={showOutputFields}
                className="flex min-h-48 flex-1 flex-col"
                hint={t('dataStudio.dataApi.inputHint')}
                headerExtra={(
                  <AppButton
                    type="button"
                    intent="secondary"
                    size="sm"
                    disabled={inputColumnOptions.length === 0}
                    onClick={() => setForm((current) => (
                      current
                        ? {
                          ...current,
                          inputFields: allInputSelected
                            ? []
                            : inputColumnOptions.map((column) => ({
                              id: `field-${Math.random().toString(36).slice(2, 9)}`,
                              name: column.name,
                              type: column.suggestedFieldType,
                              required: !column.nullable,
                            })),
                        }
                        : current
                    ))}
                  >
                    {t(allInputSelected ? 'dataStudio.dataApi.clearAll' : 'dataStudio.dataApi.selectAll')}
                  </AppButton>
                )}
              >
                <div className={CONFIGURE_API_DIALOG_DATA_SCROLL_CLASS}>
                  <DataApiInputFieldsToggleEditor
                    embedded
                    fields={form.inputFields}
                    columnOptions={inputColumnOptions}
                    isColumnOptionsLoading={edgeModelQuery.isLoading}
                    onChange={(inputFields) => setForm((current) => (
                      current ? { ...current, inputFields } : current
                    ))}
                  />
                </div>
              </FormSection>
            ) : null}
          </div>
        );
      case 'relations':
        return (
          <DataApiIncludesEditor
            includeConfigs={form.includeConfigs}
            associations={edgeModelQuery.data?.associations ?? []}
            onChange={(includeConfigs) => setForm((current) => (
              current ? { ...current, includeConfigs } : current
            ))}
          />
        );
      case 'computed':
        return (
          <DataApiComputedFieldsEditor
            computedFields={form.computedFields}
            onChange={(computedFields) => setForm((current) => (
              current ? { ...current, computedFields } : current
            ))}
          />
        );
      case 'query':
        return (
          <DataApiQueryOptionsEditor
            queryOptions={form.queryOptions}
            supportsPaging={form.model === 'GET_LIST'}
            presetOptions={form.model === 'GET_LIST' ? queryPresetOptions : []}
            onChange={(queryOptions) => setForm((current) => (
              current ? { ...current, queryOptions } : current
            ))}
          />
        );
      case 'access': {
        const entryCount = form.accessControl.allowRoles.length
          + form.accessControl.allowUsers.length
          + form.accessControl.denyRoles.length
          + form.accessControl.denyUsers.length;
        const accessMode = form.accessControl.accessMode ?? 'authenticated';
        return (
          <FormSection
            title={t('dataStudio.dataApi.access.title')}
            hint={t('dataStudio.dataApi.access.hint')}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className={cn('text-sm font-semibold', TEXT_STRONG_CLASS)}>{t(ACCESS_MODE_LABEL_KEY[accessMode])}</p>
                {accessMode === 'specific' ? (
                  <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
                    {interpolateOperationsTemplate(t('dataStudio.dataApi.access.entries'), {
                      count: entryCount.toLocaleString(locale),
                    })}
                  </p>
                ) : null}
              </div>
              <AppButton type="button" intent="secondary" size="sm" onClick={() => setAccessModalOpen(true)}>
                <Pencil className="h-3.5 w-3.5 text-indigo-600" />
                {t('dataStudio.dataApi.access.edit')}
              </AppButton>
            </div>
          </FormSection>
        );
      }
      case 'runtime':
        return (
          <div className="flex flex-col gap-1">
            <FormSection
              title={t('dataStudio.dataApi.runtime.title')}
              hint={t('dataStudio.dataApi.runtime.hint')}
            >
              <div className="flex flex-col gap-4">
                <UiCheckboxChoice
                  id="dataApiUseGlobalConfig"
                  checked={form.runtime.useGlobalConfig}
                  onChange={(checked) => setForm((current) => (
                    current ? { ...current, runtime: { ...current.runtime, useGlobalConfig: checked } } : current
                  ))}
                >
                  {t('dataStudio.dataApi.runtime.inherit')}
                </UiCheckboxChoice>

                <FormField label={t('dataStudio.dataApi.runtime.timeout')} className="w-full sm:max-w-xs">
                  <UiSelect
                    size="sm"
                    ariaLabel={t('dataStudio.dataApi.runtime.timeout')}
                    value={form.runtime.timeoutMs ?? RUNTIME_TIMEOUT_OPTIONS[0]}
                    disabled={form.runtime.useGlobalConfig}
                    onChange={(event) => setForm((current) => (
                      current ? { ...current, runtime: { ...current.runtime, timeoutMs: Number(event.target.value) } } : current
                    ))}
                    className="w-full min-w-0"
                  >
                    {RUNTIME_TIMEOUT_OPTIONS.map((value) => (
                      <option key={value} value={value}>
                        {interpolateOperationsTemplate(t('dataStudio.dataApi.runtime.milliseconds'), {
                          count: value.toLocaleString(locale),
                        })}
                      </option>
                    ))}
                  </UiSelect>
                </FormField>

                <UiCheckboxChoice
                  id="dataApiEnableLogs"
                  checked={form.runtime.enableLogs ?? false}
                  onChange={(checked) => setForm((current) => (
                    current ? { ...current, runtime: { ...current.runtime, enableLogs: checked } } : current
                  ))}
                >
                  {t('dataStudio.dataApi.runtime.log')}
                </UiCheckboxChoice>
              </div>
            </FormSection>

            <FormSection
              title={t('dataStudio.dataApi.context.title')}
              divided
              hint={t('dataStudio.dataApi.context.hint')}
            >
              <div className="flex flex-col gap-4">
                {renderContextGroup('observed')}
                {renderContextGroup('claimed')}
                {(form.clientContextFields ?? []).some((field) => field.id === 'location' && field.mode === 'require') ? (
                  <p className="text-xs text-amber-700">
                    {t('dataStudio.dataApi.context.locationWarning')}
                  </p>
                ) : null}
              </div>
            </FormSection>

            {form.model === 'PUT' || form.model === 'PATCH' || form.model === 'DELETE' ? (
            <FormSection
              title={t('dataStudio.dataApi.changeReason.title')}
              divided
              hint={t('dataStudio.dataApi.changeReason.hint')}
            >
              <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <ChangeReasonPolicyFields
                  value={form.changeReason}
                  folderOwnerKey={target.definitionId
                    ? changeReasonFolderOwnerKeyForDataApi(target.definitionId)
                    : changeReasonFolderOwnerKeyForDataApiDraft(target.edgeModelId, form.apiName)}
                  folderTitle={form.apiName.trim() ? `Data API ${form.apiName.trim()}` : 'Data API'}
                  onChange={(patch) => setForm((current) => (
                    current ? { ...current, changeReason: { ...current.changeReason, ...patch } } : current
                  ))}
                />
              </div>
            </FormSection>
            ) : null}

            <FormSection
              title={t('dataStudio.listAccess.tab.recordScope')}
              divided
              hint={t('dataStudio.dataApi.recordScope.hint')}
            >
              {recordPoliciesQuery.isError ? (
                <QueryErrorPanel
                  message={formatActionError(recordPoliciesQuery.error, t, 'recordPolicy.loadFailed')}
                  onRetry={() => { void recordPoliciesQuery.refetch(); }}
                  isRetrying={recordPoliciesQuery.isFetching}
                />
              ) : (
              <RecordScopeOperationScopeField
                filters={recordPoliciesQuery.data ?? []}
                tree={form.recordScopeTree}
                disabled={!form}
                onChange={(recordScopeTree) => {
                  setForm((current) => (current ? { ...current, recordScopeTree } : current));
                }}
              />
              )}
            </FormSection>

            <FunctionCacheConfig
              targetFn={{
                method: 'GET',
                cacheEnabled: form.runtime.cacheEnabled,
                cacheTtlMs: form.runtime.cacheTtlMs,
                cacheByParam: form.runtime.cacheByParam,
                cacheByUser: form.runtime.cacheByUser,
              }}
              updateTarget={({ method: _method, ...cacheUpdates }) => setForm((current) => {
                if (!current) {
                  return current;
                }
                const runtime: EdgeApiRuntimeSettings = { ...current.runtime };
                if (cacheUpdates.cacheEnabled !== undefined && cacheUpdates.cacheEnabled !== null) {
                  runtime.cacheEnabled = cacheUpdates.cacheEnabled;
                }
                if (cacheUpdates.cacheTtlMs !== undefined && cacheUpdates.cacheTtlMs !== null) {
                  runtime.cacheTtlMs = cacheUpdates.cacheTtlMs;
                }
                if (cacheUpdates.cacheByParam !== undefined && cacheUpdates.cacheByParam !== null) {
                  runtime.cacheByParam = cacheUpdates.cacheByParam;
                }
                if (cacheUpdates.cacheByUser !== undefined && cacheUpdates.cacheByUser !== null) {
                  runtime.cacheByUser = cacheUpdates.cacheByUser;
                }
                return { ...current, runtime };
              })}
            />
          </div>
        );
      case 'hooks': {
        const hooks = form.runtime.hooks ?? {};
        const summaryKey = hooks.before && hooks.after
          ? 'dataStudio.dataApi.hooks.both'
          : hooks.before
            ? 'dataStudio.dataApi.hooks.before'
            : hooks.after
              ? 'dataStudio.dataApi.hooks.after'
              : 'dataStudio.dataApi.hooks.none';
        return (
          <FormSection
            title={t('dataStudio.dataApi.tab.hooks')}
            hint={t('dataStudio.dataApi.hooks.hint')}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={cn('text-sm font-semibold', TEXT_STRONG_CLASS)}>{t(summaryKey)}</p>
              <AppButton type="button" intent="secondary" size="sm" onClick={() => setHooksModalOpen(true)}>
                <Pencil className="h-3.5 w-3.5 text-indigo-600" />
                {t('dataStudio.dataApi.hooks.edit')}
              </AppButton>
            </div>
          </FormSection>
        );
      }
      case 'test': {
        const editingOperation = editingDefinition
          ? (target.operationId
            ? editingDefinition.operations.find((item) => item.id === target.operationId)
            : editingDefinition.operations[0])
          : null;
        return editingDefinition && editingOperation ? (
          <DataApiOperationTestPanel
            definitionId={editingDefinition.id}
            method={editingOperation.method}
            path={editingOperation.pathPattern}
          />
        ) : null;
      }
      case 'chat':
        return (
          <div className={CONFIGURE_API_DIALOG_DATA_SCROLL_CLASS}>
            <ChatDescriptionSection
              value={form.chatDescription}
              onChange={(chatDescription) => setForm((current) => (current ? { ...current, chatDescription } : current))}
              buildDraftRequest={() => {
                if (!edgeModelQuery.data) return null;
                const definitionMeta = buildConfigureDataApiDefinitionPayload(target.row.name, form);
                return {
                  kind: 'data-api',
                  edgeModelId: target.edgeModelId,
                  key: definitionMeta.key,
                  label: definitionMeta.label,
                  operation: buildConfigureDataApiOperation(
                    target.row.name,
                    target.objectType,
                    form,
                    resolvedPrimaryKey,
                    edgeModelQuery.data,
                  ),
                };
              }}
              disabled={!form.apiName.trim()}
            />
          </div>
        );
      default:
        return null;
    }
  };

  const dialogTitle = t(mode === 'edit' ? 'dataStudio.dataApi.editTitle' : 'dataStudio.dataApi.createTitle');
  const publishKey = mode === 'edit' ? 'dataStudio.dataApi.savePublish' : 'dataStudio.dataApi.createTitle';
  const PublishIcon = mode === 'edit' ? Rocket : Plus;
  const canTestOperation = mode === 'edit' && Boolean(editingDefinition) && Boolean(
    target.operationId
      ? editingDefinition?.operations.some((item) => item.id === target.operationId)
      : editingDefinition?.operations.length,
  );
  const visibleConfigTabs = CONFIG_TABS.filter((tab) => {
    if (tab.id === 'test') {
      return canTestOperation;
    }
    return isReadOperation || !['relations', 'computed', 'query'].includes(tab.id);
  });

  const modelLabel = (option: RouteComposerOption) => t(`dataStudio.dataApi.model.${option}`);
  const closeDialog = isSubmitting ? ignoreClose : onClose;
  const sizeLabel = t(isMaximized ? 'dataStudio.dataApi.restoreSize' : 'dataStudio.dataApi.maximize');

  const renderMain = () => {
    if (failedLoadQuery) {
      return (
        <QueryErrorPanel
          message={formatActionError(failedLoadQuery.error, t, 'dataStudio.dataApi.error.loadFailed')}
          onRetry={() => { definitionLoadQueries.forEach((query) => { void query.refetch(); }); }}
          isRetrying={failedLoadQuery.isFetching}
        />
      );
    }
    if (isApiMissing) {
      return <DialogErrorText>{t('dataStudio.dataApi.error.missing')}</DialogErrorText>;
    }
    if (!seeded) {
      return (
        <p role="status" className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.dataApi.loading')}</p>
      );
    }
    return (
      <>
        <FormField label={t('dataStudio.dataApi.model')} className="shrink-0 md:hidden">
          <UiSelect
            size="sm"
            ariaLabel={t('dataStudio.dataApi.model')}
            value={form.model}
            className="w-full min-w-0"
            onChange={(event) => handleModelChange(event.target.value as RouteComposerOption)}
          >
            {modelOptions.map((option) => (
              <option key={option} value={option}>{modelLabel(option)}</option>
            ))}
          </UiSelect>
        </FormField>
        <UiTabs
          ariaLabel={dialogTitle}
          className={CONFIGURE_API_DIALOG_TABS_CLASS}
          panelLifecycle="unmount"
          selectedKey={activeTab}
          onSelectionChange={(key) => setActiveTab(key as ConfigureDataApiConfigTabId)}
          items={visibleConfigTabs.map((tab) => ({
            id: tab.id,
            label: t(tab.labelKey),
            content: tab.id === activeTab ? (
              <div className="flex h-full min-h-0 flex-col overflow-y-auto pt-3">
                {renderTabContent(tab.id)}
              </div>
            ) : null,
          }))}
        />
      </>
    );
  };

  return (
    <>
    <CreateEditModalShell
      size={isMaximized ? 'maximized' : '5xl'}
      gradient={false}
      shellClassName={cn(
        CONFIGURE_API_DIALOG_SHELL_CLASS,
        !isMaximized && 'lg:h-[min(88vh,56rem)] lg:max-w-6xl',
      )}
      ariaLabel={dialogTitle}
      title={<DialogHeaderTitle icon={mode === 'edit' ? Settings2 : Route} title={dialogTitle} />}
      subtitle={contextHeaderBand}
      subtitleTone="shell"
      subtitleClassName="!py-2"
      metaBand={apiNameHeaderBand}
      metaBandTone="elevated"
      metaBandClassName="!pt-3.5 !pb-3"
      onClose={closeDialog}
      onBackdropClick={closeDialog}
      closeOnEscape={!isSubmitting && !isAccessModalOpen && !isHooksModalOpen}
      showCloseButton={!isSubmitting}
      headerExtra={(
        <AppButton
          closeIcon
          size="icon-sm"
          className="hidden md:inline-flex"
          aria-label={sizeLabel}
          title={sizeLabel}
          disabled={isSubmitting}
          onClick={() => setIsMaximized((value) => !value)}
        >
          {isMaximized ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </AppButton>
      )}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      bodyClassName={CONFIGURE_API_DIALOG_BODY_CLASS}
      footerClassName="!mt-0"
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isSubmitting} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={!canPublish}
            onClick={() => { void handlePublish(); }}
          >
            {isSubmitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PublishIcon className="h-3.5 w-3.5" />
            )}
            {t(isSubmitting ? 'dataStudio.dataApi.publishing' : publishKey)}
          </AppButton>
        </>
      )}
    >
      <div className={CONFIGURE_API_DIALOG_COLUMNS_CLASS}>
        <aside className={CONFIGURE_API_DIALOG_SIDEBAR_CLASS}>
          <p className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>{t('dataStudio.dataApi.model')}</p>
          <div className="flex flex-col gap-2" role="group" aria-label={t('dataStudio.dataApi.model')}>
            {modelOptions.map((option) => {
              const selected = form.model === option;
              const httpMethod = resolveComposerHttpMethod(option);

              return (
                <AppButton
                  key={option}
                  type="button"
                  intent={selected ? 'toggle-on' : 'toggle-off'}
                  size="sm"
                  className="h-auto min-h-8 w-full justify-between gap-2 whitespace-normal py-1"
                  disabled={!seeded || isSubmitting}
                  aria-pressed={selected}
                  onClick={() => handleModelChange(option)}
                >
                  <span className="min-w-0 break-words text-start leading-snug">{modelLabel(option)}</span>
                  <bdi
                    className={cn(
                      'inline-flex shrink-0 items-center justify-center rounded-full border px-1.5 font-mono text-xs font-semibold',
                      METHOD_BADGE_WIDTH_CLASS,
                      METHOD_THEME[httpMethod].badge,
                    )}
                  >
                    {httpMethod}
                  </bdi>
                </AppButton>
              );
            })}
          </div>
        </aside>

        <div className={cn(CONFIGURE_API_DIALOG_MAIN_CLASS, 'p-4')}>
          {renderMain()}
          {error ? <DialogErrorText className="shrink-0">{error}</DialogErrorText> : null}
        </div>
      </div>
    </CreateEditModalShell>

    {isAccessModalOpen ? (
      <AccessControlModal
        open
        titlePath={pathPreview}
        accessControl={form.accessControl}
        onClose={() => setAccessModalOpen(false)}
        onChange={(accessControl) => setForm((current) => (
          current ? { ...current, accessControl } : current
        ))}
        onSave={() => setAccessModalOpen(false)}
      />
    ) : null}

    {isHooksModalOpen ? (
      <ServerFunctionHooksModal
        open
        titlePath={pathPreview}
        hooks={form.runtime.hooks ?? {}}
        onClose={() => setHooksModalOpen(false)}
        onChange={(hooks) => setForm((current) => (
          current ? { ...current, runtime: { ...current.runtime, hooks } } : current
        ))}
        onSave={() => setHooksModalOpen(false)}
      />
    ) : null}
    </>
  );
};
