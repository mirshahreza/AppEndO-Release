import * as React from 'react';
import {
  type LucideIcon,
  Columns3,
  FileSpreadsheet,
  Layers,
  Lightbulb,
  Link2,
  ListFilter,
  MousePointerClick,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { DesignerApiOperationMethod } from '../../../../domain/component-designer/types';
import type { ApiFormField } from '../../../../domain/component-designer/apiFieldSchema';
import { inferResourceNameFromEndpoint } from '../../../../domain/component-designer/bindingResourceModel';
import {
  CRUD_SET_CREATE_LAYOUTS,
  CRUD_SET_DEFAULT_ACTIONS,
  CRUD_SET_DEFAULT_DIALOGS,
  CRUD_SET_DEFAULT_GRID,
  CRUD_SET_DEFAULT_KANBAN,
  CRUD_SET_DEFAULT_PAGING,
  CRUD_SET_DEFAULT_SORTING,
  CRUD_SET_EXPORT_FORMATS,
  CRUD_SET_LIST_BODY_KINDS,
  CRUD_SET_PATCH_OPEN_FROM_ACTIONS,
  allocateCrudSetColumnId,
  crudSetColumnId,
  crudSetHumanizeField,
  crudSetRequiresReadOne,
  isCrudSetCollectionMode,
  isCrudSetCreateLayout,
  migrateCrudSetSpecForKanbanBody,
  parseCrudSetListBody,
  toggleCrudSetExportFormat,
  type CrudSetActionsConfig,
  type CrudSetCollectionMode,
  type CrudSetCreateApi,
  type CrudSetCreateLayout,
  type CrudSetDialogsConfig,
  type CrudSetExportFormat,
  type CrudSetFilterBarConfig,
  type CrudSetFilterBarFilter,
  type CrudSetGridColumn,
  type CrudSetGridConfig,
  type CrudSetKanbanConfig,
  type CrudSetListBodyKind,
  type CrudSetPagingConfig,
  type CrudSetPatchApi,
  type CrudSetPatchInteraction,
  type CrudSetPatchKind,
  type CrudSetSortingConfig,
  type CrudSetSpec,
} from '../../../../domain/component-designer/crudSetSpec';
import {
  suggestCrudSetColumnFromField,
  suggestCrudSetColumns,
  suggestCrudSetFilterBar,
  suggestCrudSetFilterFromField,
  suggestCrudSetPieces,
  type CrudSetRouteHint,
} from '../../../../domain/component-designer/crudSetSuggestions';
import { useAccessibleApiRoutesQuery } from '../../../../shared/api/queries/my-apis';
import {
  resolveEndpointResponseFormFieldsFromOpenApi,
  useApiEndpointSchemaQuery,
} from '../../../../shared/api/queries/api-endpoint-schema';
import { AppButton } from '../../../../shared/ui/AppButton';
import { CrudSetColumnList } from '../../../../shared/ui/CrudSetColumnList';
import { CrudSetDialogFields } from '../../../../shared/ui/CrudSetDialogFields';
import { CrudSetFilterBarFilterFields } from '../../../../shared/ui/CrudSetFilterBarFields';
import { CrudSetGridFields } from '../../../../shared/ui/CrudSetGridFields';
import { CrudSetKanbanFields } from '../../../../shared/ui/CrudSetKanbanFields';
import { CrudSetPagingFields } from '../../../../shared/ui/CrudSetPagingFields';
import { CrudSetSortingFields } from '../../../../shared/ui/CrudSetSortingFields';
import {
  FormField,
  FormSection,
  UiCheckbox,
  UiInput,
  UiRadioChoiceGroup,
  UiSelect,
} from '../../../../shared/ui';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import {
  useWizardText,
  WizardCode,
  WizardLoading,
  WizardNotice,
  WizardStepError,
} from '../bindingWizardParts';
import { BindingApiEndpointPicker } from '../BindingApiEndpointPicker';
import { findAccessibleApiRouteMatch } from '../../lib/bindingApiEndpointSearch';
import { type CatalogCreateKind, type CreateComponentIdentity } from './catalogCreateKinds';

/** Titles and descriptions come from `designer.createWizard.step.<id>`. */
export const CRUD_SET_WIZARD_STEP_ICONS: ReadonlyArray<readonly [id: string, icon: LucideIcon]> = [
  ['collection', Layers],
  ['listApi', Link2],
  ['columns', Columns3],
  ['filterBar', ListFilter],
  ['create', Plus],
  ['patch', MousePointerClick],
  ['delete', Trash2],
  ['export', FileSpreadsheet],
];

type FilterBar = ReturnType<typeof suggestCrudSetFilterBar>;
type FilterBarFilter = ReturnType<typeof suggestCrudSetFilterFromField>;

const isCompleteFilter = (filter: FilterBarFilter): boolean => (
  Boolean(filter.field.trim())
  && (filter.optionsFrom === 'distinct-rows' || filter.options.some((option) => Boolean(option.value.trim())))
);

/** Suggested boolean filters carry English option texts; the user sees and keeps them, so use their language. */
const translateBooleanOptions = (filter: FilterBarFilter, t: (key: string) => string): FilterBarFilter => {
  const values = filter.options.map((option) => option.value).join();
  return values === 'true,false'
    ? {
      ...filter,
      options: [
        { value: 'true', label: t('grid.boolean.yes') },
        { value: 'false', label: t('grid.boolean.no') },
      ],
    }
    : filter;
};

const withTranslatedBooleanOptions = (bar: FilterBar, t: (key: string) => string): FilterBar => ({
  ...bar,
  filters: (bar.filters ?? []).map((filter) => translateBooleanOptions(filter, t)),
});

const CRUD_SET_WIZARD_LIST_STEP_INDEX = 1;
const CRUD_SET_WIZARD_COLUMNS_STEP_INDEX = 2;
const CRUD_SET_WIZARD_FILTER_BAR_STEP_INDEX = 3;
const CRUD_SET_WIZARD_CREATE_STEP_INDEX = 4;
const CRUD_SET_WIZARD_PATCH_STEP_INDEX = 5;
const CRUD_SET_WIZARD_DELETE_STEP_INDEX = 6;
const CRUD_SET_WIZARD_EXPORT_STEP_INDEX = 7;
const CRUD_SET_WIZARD_NAME_STEP_INDEX = CRUD_SET_WIZARD_STEP_ICONS.length;

type CreateDraft = CrudSetCreateApi;
type PatchDraft = CrudSetPatchApi & { openFromColumnId?: string };
type CollectionModeDraft = CrudSetCollectionMode | '';

const newItemId = (prefix: string): string => (
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
);

/** One checkbox per line, with a full-size touch target. */
const CHECK_ROW_CLASS = 'min-h-6 [@media(pointer:coarse)]:min-h-11';
const CHECK_STACK_CLASS = 'flex flex-col items-start gap-1';

const SuggestionNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className={cn('flex items-start gap-2 ps-[4px] text-sm', TEXT_SECONDARY_CLASS)}>
    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
    <span className="min-w-0">{children}</span>
  </p>
);

const FieldChecklist: React.FC<{
  fields: readonly ApiFormField[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  ariaLabel: string;
}> = ({ fields, selected, onChange, ariaLabel }) => {
  const { t } = useWizardText();
  const selectedSet = new Set(selected);
  return (
    <FormField label={ariaLabel}>
      <div className="flex flex-col gap-1" role="group" aria-label={ariaLabel}>
        {fields.map((field) => (
          <UiCheckbox
            key={field.name}
            size="sm"
            className={CHECK_ROW_CLASS}
            checked={selectedSet.has(field.name)}
            onChange={(event) => {
              if (event.target.checked) {
                onChange([...selected, field.name]);
                return;
              }
              onChange(selected.filter((name) => name !== field.name));
            }}
          >
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <bdi>{crudSetHumanizeField(field.name)}</bdi>
              <WizardCode className={TEXT_MUTED_CLASS}>{field.name}</WizardCode>
            </span>
          </UiCheckbox>
        ))}
        {fields.length === 0 ? (
          <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t('designer.createWizard.crud.pickListFirst')}</p>
        ) : null}
      </div>
    </FormField>
  );
};

/** A column added from the list's API fields gets the display settings suggested for that field. */
const withFieldSuggestions = (
  previous: readonly CrudSetGridColumn[],
  next: CrudSetGridColumn[],
  fields: readonly ApiFormField[],
): CrudSetGridColumn[] => {
  const added = next.length === previous.length + 1 ? next[next.length - 1] : undefined;
  const field = added && fields.find((item) => item.name === added.field);
  return field
    ? [...next.slice(0, -1), { ...suggestCrudSetColumnFromField(field), id: allocateCrudSetColumnId(previous, field.name) }]
    : next;
};

export type CreateCrudSetWizardHandle = {
  validateStep: (stepIndex: number) => boolean;
  handleNext: (stepIndex: number, nameStepIndex: number) => { jumpTo: number } | boolean;
  getSpec: (identity: CreateComponentIdentity) => CrudSetSpec | null;
  suggestedName: string;
};

type CreateCrudSetWizardStepsProps = {
  open: boolean;
  visibleStep: number;
};

export const CreateCrudSetWizardSteps = React.forwardRef<CreateCrudSetWizardHandle, CreateCrudSetWizardStepsProps>(
  function CreateCrudSetWizardSteps({ open, visibleStep }, ref) {
  const { t, text } = useWizardText();
  const routesQuery = useAccessibleApiRoutesQuery();
  const [collectionMode, setCollectionMode] = React.useState<CollectionModeDraft>('');
  const [listPath, setListPath] = React.useState('');
  const [listMethod, setListMethod] = React.useState<DesignerApiOperationMethod>('GET');
  const [listBody, setListBody] = React.useState<CrudSetListBodyKind>('grid');
  const [pagination, setPagination] = React.useState(true);
  const [paging, setPaging] = React.useState<CrudSetPagingConfig>({ ...CRUD_SET_DEFAULT_PAGING });
  const [sorting, setSorting] = React.useState<CrudSetSortingConfig>({ ...CRUD_SET_DEFAULT_SORTING });
  const [grid, setGrid] = React.useState<CrudSetGridConfig>({ ...CRUD_SET_DEFAULT_GRID });
  const [kanban, setKanban] = React.useState<CrudSetKanbanConfig>({ ...CRUD_SET_DEFAULT_KANBAN });
  const [actions, setActions] = React.useState<CrudSetActionsConfig>({ ...CRUD_SET_DEFAULT_ACTIONS });
  const [dialogs, setDialogs] = React.useState<CrudSetDialogsConfig>({ ...CRUD_SET_DEFAULT_DIALOGS });
  const [columns, setColumns] = React.useState<CrudSetGridColumn[]>([]);
  const [filterBar, setFilterBar] = React.useState<CrudSetFilterBarConfig>({ enabled: true, search: true, searchClear: true, filters: [] });
  const [creates, setCreates] = React.useState<CreateDraft[]>([]);
  const [includeCreate, setIncludeCreate] = React.useState(false);
  const [patches, setPatches] = React.useState<PatchDraft[]>([]);
  const [includePatches, setIncludePatches] = React.useState(false);
  const [includeDelete, setIncludeDelete] = React.useState(false);
  const [deletePath, setDeletePath] = React.useState('');
  const [deleteMethod, setDeleteMethod] = React.useState<DesignerApiOperationMethod>('DELETE');
  const [readOnePath, setReadOnePath] = React.useState('');
  const [readOneMethod, setReadOneMethod] = React.useState<DesignerApiOperationMethod>('GET');
  const [exportEnabled, setExportEnabled] = React.useState(true);
  const [exportFormats, setExportFormats] = React.useState<CrudSetExportFormat[]>([...CRUD_SET_EXPORT_FORMATS]);
  const [exportFormat, setExportFormat] = React.useState<CrudSetExportFormat>('xlsx');
  const [exportIncludeHeader, setExportIncludeHeader] = React.useState(true);
  const [refreshEnabled, setRefreshEnabled] = React.useState(true);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = React.useState(false);
  const [createLayout, setCreateLayout] = React.useState<CrudSetCreateLayout>('split');
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const columnsTouchedRef = React.useRef(false);
  const filterBarTouchedRef = React.useRef(false);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    setCollectionMode('');
    setListPath('');
    setListMethod('GET');
    setListBody('grid');
    setPagination(true);
    setPaging({ ...CRUD_SET_DEFAULT_PAGING });
    setSorting({ ...CRUD_SET_DEFAULT_SORTING });
    setGrid({ ...CRUD_SET_DEFAULT_GRID });
    setKanban({ ...CRUD_SET_DEFAULT_KANBAN });
    setActions({ ...CRUD_SET_DEFAULT_ACTIONS });
    setDialogs({ ...CRUD_SET_DEFAULT_DIALOGS });
    setColumns([]);
    setFilterBar({ enabled: true, search: true, searchClear: true, filters: [] });
    setCreates([]);
    setIncludeCreate(false);
    setPatches([]);
    setIncludePatches(false);
    setIncludeDelete(false);
    setDeletePath('');
    setDeleteMethod('DELETE');
    setReadOnePath('');
    setReadOneMethod('GET');
    setExportEnabled(true);
    setExportFormats([...CRUD_SET_EXPORT_FORMATS]);
    setExportFormat('xlsx');
    setExportIncludeHeader(true);
    setRefreshEnabled(true);
    setAutoRefreshEnabled(false);
    setCreateLayout('split');
    setValidationError(null);
    columnsTouchedRef.current = false;
    filterBarTouchedRef.current = false;
  }, [open]);

  const routes = routesQuery.data ?? [];
  const matchedList = React.useMemo(
    () => findAccessibleApiRouteMatch(routes, listPath, listMethod),
    [listMethod, listPath, routes],
  );
  const schemaQuery = useApiEndpointSchemaQuery(open ? matchedList?.id ?? null : null, {
    refresh: visibleStep >= CRUD_SET_WIZARD_LIST_STEP_INDEX,
  });
  // A refused request resolves with an error body instead of a spec, so the body is checked too.
  const schemaFailed = schemaQuery.isError
    || (schemaQuery.isFetched && Boolean(matchedList) && !(schemaQuery.data as { paths?: unknown } | null | undefined)?.paths);
  const listFields = React.useMemo(
    () => (schemaQuery.data ? resolveEndpointResponseFormFieldsFromOpenApi(schemaQuery.data, listMethod) : []),
    [listMethod, schemaQuery.data],
  );

  React.useEffect(() => {
    if (columnsTouchedRef.current || listFields.length === 0) {
      return;
    }
    setColumns(suggestCrudSetColumns(listFields));
  }, [listFields]);

  React.useEffect(() => {
    if (filterBarTouchedRef.current || listFields.length === 0) {
      return;
    }
    setFilterBar(withTranslatedBooleanOptions(suggestCrudSetFilterBar(listFields), t));
  }, [listFields]);

  const routeHints: CrudSetRouteHint[] = React.useMemo(
    () => routes.map((route) => ({
      id: route.id,
      name: route.name,
      method: route.method,
      path: route.path,
    })),
    [routes],
  );

  const applySuggestions = React.useCallback(() => {
    const suggested = suggestCrudSetPieces({
      listPath,
      listFields,
      routes: routeHints,
    });
    setListBody(suggested.listBody);
    setPagination(suggested.pagination);
    setPaging(suggested.paging);
    setSorting(suggested.sorting);
    setGrid(suggested.grid);
    setKanban(suggested.kanban ?? { ...CRUD_SET_DEFAULT_KANBAN });
    setActions(suggested.actions);
    setDialogs(suggested.dialogs);
    setColumns(suggested.columns.length > 0 ? suggested.columns : [{ field: 'id', label: 'Id' }]);
    columnsTouchedRef.current = false;
    setFilterBar(withTranslatedBooleanOptions(suggested.filterBar, t));
    filterBarTouchedRef.current = false;
    setCreates(suggested.createApis);
    setIncludeCreate(suggested.createApis.length > 0);
    setPatches(suggested.patches);
    setIncludePatches(suggested.patches.length > 0);
    setIncludeDelete(Boolean(suggested.deleteApi));
    setDeletePath(suggested.deleteApi?.endpointId ?? '');
    setReadOnePath(suggested.readOneApi?.endpointId ?? '');
    setExportEnabled(suggested.export.enabled !== false);
    setExportFormats(suggested.export.formats?.length ? [...suggested.export.formats] : [...CRUD_SET_EXPORT_FORMATS]);
    setExportFormat(suggested.export.defaultFormat ?? 'xlsx');
    setExportIncludeHeader(suggested.export.defaultIncludeHeader !== false);
    setRefreshEnabled(suggested.refresh !== false);
    setAutoRefreshEnabled(false);
    setCreateLayout('split');
  }, [listFields, listPath, routeHints, t]);

  const buildSpec = React.useCallback((identity: CreateComponentIdentity): CrudSetSpec | null => {
    const enabledColumns = columns.filter((column) => column.field.trim());
    if (!listPath.trim() || enabledColumns.length === 0) {
      return null;
    }
    const createApis = includeCreate
      ? creates.filter((create) => create.endpointId.trim() && create.label.trim())
      : [];
    const patchApis = includePatches
      ? patches.filter((patch) => patch.endpointId.trim() && patch.label.trim())
      : [];
    const spec: CrudSetSpec = {
      name: identity.name,
      tags: undefined,
      listApi: { endpointId: listPath.trim() },
      listBody,
      pagination: (listBody === 'grid' || listBody === 'kanban') ? pagination : false,
      paging: (listBody === 'grid' || listBody === 'kanban') && pagination ? paging : undefined,
      sorting,
      grid,
      actions,
      dialogs,
      columns: enabledColumns,
      filterBar: {
        enabled: filterBar.enabled !== false,
        search: filterBar.search !== false,
        searchClear: filterBar.searchClear !== false,
        searchPlaceholder: filterBar.searchPlaceholder?.trim() || undefined,
        filters: (filterBar.filters ?? []).filter(isCompleteFilter),
      },
      createApis,
      createLayout: createApis.length >= 2 ? createLayout : undefined,
      patches: patchApis.map((patch) => ({
        ...patch,
        openFromColumnId: patch.openFromColumnId?.trim() || undefined,
      })),
      export: {
        enabled: exportEnabled,
        formats: exportFormats,
        defaultFormat: exportFormats.includes(exportFormat) ? exportFormat : exportFormats[0] ?? 'xlsx',
        defaultIncludeHeader: exportIncludeHeader,
      },
      refresh: refreshEnabled,
      autoRefresh: refreshEnabled && autoRefreshEnabled ? { enabled: true, seconds: 5 } : undefined,
    };
    if (listBody === 'kanban') {
      spec.kanban = kanban;
    }
    if (includeDelete && deletePath.trim()) {
      spec.deleteApi = { endpointId: deletePath.trim() };
    }
    if (readOnePath.trim()) {
      spec.readOneApi = { endpointId: readOnePath.trim() };
    }
    return spec;
  }, [
    columns,
    creates,
    createLayout,
    deletePath,
    dialogs,
    exportEnabled,
    exportFormat,
    exportFormats,
    exportIncludeHeader,
    filterBar,
    grid,
    kanban,
    actions,
    includeCreate,
    includeDelete,
    includePatches,
    listBody,
    listPath,
    pagination,
    paging,
    patches,
    readOnePath,
    refreshEnabled,
    autoRefreshEnabled,
    sorting,
  ]);

  const needsReadOne = crudSetRequiresReadOne({
    patches: includePatches ? patches : [],
    deleteApi: includeDelete ? { endpointId: deletePath } : undefined,
  });

  const validateStep = React.useCallback((stepIndex: number): boolean => {
    if (stepIndex === 0) {
      if (!isCrudSetCollectionMode(collectionMode)) {
        setValidationError(t('designer.createWizard.crud.error.mode'));
        return false;
      }
    }
    if (stepIndex === CRUD_SET_WIZARD_LIST_STEP_INDEX) {
      if (!listPath.trim()) {
        setValidationError(t('designer.createWizard.crud.error.listApi'));
        return false;
      }
    }
    if (stepIndex === CRUD_SET_WIZARD_COLUMNS_STEP_INDEX && columns.filter((column) => column.field.trim()).length === 0) {
      setValidationError(t('designer.createWizard.crud.error.columns'));
      return false;
    }
    const fail = (key: string): boolean => {
      setValidationError(t(key));
      return false;
    };
    // `buildSpec` leaves out incomplete pieces, so each step stops here first.
    if (
      stepIndex === CRUD_SET_WIZARD_FILTER_BAR_STEP_INDEX
      && filterBar.enabled !== false
      && (filterBar.filters ?? []).some((filter) => !isCompleteFilter(filter))
    ) {
      return fail('designer.createWizard.crud.error.filters');
    }
    if (
      stepIndex === CRUD_SET_WIZARD_CREATE_STEP_INDEX
      && includeCreate
      && (creates.length === 0 || creates.some((create) => !create.endpointId.trim() || !create.label.trim()))
    ) {
      return fail('designer.createWizard.crud.error.creates');
    }
    if (
      stepIndex === CRUD_SET_WIZARD_PATCH_STEP_INDEX
      && includePatches
      && (patches.length === 0 || patches.some((patch) => !patch.endpointId.trim() || !patch.label.trim()))
    ) {
      return fail('designer.createWizard.crud.error.patches');
    }
    if (stepIndex === CRUD_SET_WIZARD_DELETE_STEP_INDEX) {
      if (includeDelete && !deletePath.trim()) {
        return fail('designer.createWizard.crud.error.delete');
      }
      if (needsReadOne && !readOnePath.trim()) {
        return fail('designer.createWizard.crud.error.readOneHere');
      }
    }
    setValidationError(null);
    return true;
  }, [
    collectionMode,
    columns,
    creates,
    deletePath,
    filterBar,
    includeCreate,
    includeDelete,
    includePatches,
    listPath,
    needsReadOne,
    patches,
    readOnePath,
    t,
  ]);

  const handleNext = React.useCallback((stepIndex: number, nameStepIndex: number): { jumpTo: number } | boolean => {
    if (!validateStep(stepIndex)) {
      return false;
    }
    if (collectionMode === 'suggest-then-cut' && stepIndex === CRUD_SET_WIZARD_LIST_STEP_INDEX) {
      applySuggestions();
      return { jumpTo: nameStepIndex };
    }
    return true;
  }, [applySuggestions, collectionMode, validateStep]);

  const getSpec = React.useCallback((identity: CreateComponentIdentity): CrudSetSpec | null => {
    if (!isCrudSetCollectionMode(collectionMode)) {
      setValidationError(t('designer.createWizard.crud.error.mode'));
      return null;
    }
    if (!listPath.trim()) {
      setValidationError(t('designer.createWizard.crud.error.listApi'));
      return null;
    }
    const spec = buildSpec(identity);
    if (!spec) {
      setValidationError(t('designer.createWizard.crud.error.columns'));
      return null;
    }
    if (crudSetRequiresReadOne(spec) && !spec.readOneApi?.endpointId.trim()) {
      setValidationError(t('designer.createWizard.crud.error.readOne'));
      return null;
    }
    setValidationError(null);
    return spec;
  }, [buildSpec, collectionMode, listPath, t]);

  React.useImperativeHandle(ref, () => ({
    validateStep,
    handleNext,
    getSpec,
    suggestedName: inferResourceNameFromEndpoint(listPath) || 'records',
  }), [getSpec, handleNext, listPath, validateStep]);

  const booleanFields = listFields.filter((field) => field.type === 'boolean');

  const removeButton = (label: string, onClick: () => void) => (
    <AppButton type="button" size="icon-sm" intent="destructive-soft" aria-label={label} onClick={onClick}>
      <Trash2 className="h-3.5 w-3.5" aria-hidden />
    </AppButton>
  );

  // The final check runs from the Name step, so only its message is shown there.
  if (visibleStep >= CRUD_SET_WIZARD_NAME_STEP_INDEX) {
    return validationError ? <WizardStepError message={validationError} /> : null;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <WizardStepError message={validationError} />

      {visibleStep === 0 ? (
        <FormSection title={t('designer.createWizard.step.collection.title')}>
          <p className={cn('ps-[4px] text-sm', TEXT_SECONDARY_CLASS)}>{t('designer.createWizard.crud.question')}</p>
          <UiRadioChoiceGroup
            ariaLabel={t('designer.createWizard.crud.question')}
            value={collectionMode}
            onChange={(value) => {
              setCollectionMode(isCrudSetCollectionMode(value) ? value : '');
              setValidationError(null);
            }}
            options={[
              { value: 'suggest-then-cut', label: t('designer.createWizard.crud.mode.suggest') },
              { value: 'decide-now', label: t('designer.createWizard.crud.mode.decide') },
            ]}
          />
          <SuggestionNote>{t('designer.createWizard.crud.note.mode')}</SuggestionNote>
        </FormSection>
      ) : null}

      {visibleStep === 1 ? (
        <FormSection title={t('designer.createWizard.step.listApi.title')}>
          <SuggestionNote>{t('designer.createWizard.crud.note.list')}</SuggestionNote>
          <FormField label={t('designer.createWizard.crud.listApi')} required>
            <BindingApiEndpointPicker
              value={listPath}
              method={listMethod}
              onChange={(path) => {
                setListPath(path);
                columnsTouchedRef.current = false;
                filterBarTouchedRef.current = false;
                setValidationError(null);
              }}
              onMethodChange={setListMethod}
              methodFilter={['GET']}
              autoFocus
            />
          </FormField>
          {schemaQuery.isFetching ? (
            <WizardLoading>{t('designer.createWizard.crud.reading')}</WizardLoading>
          ) : null}
          {!schemaQuery.isFetching && schemaFailed ? (
            <WizardNotice
              tone="error"
              action={(
                <AppButton type="button" size="sm" intent="secondary" onClick={() => { void schemaQuery.refetch(); }}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                  {t('errors.retry')}
                </AppButton>
              )}
            >
              {t('designer.createWizard.crud.schemaFailed')}
            </WizardNotice>
          ) : null}
          {!schemaQuery.isFetching && matchedList && listFields.length > 0 ? (
            <p className="ps-[4px] text-sm text-emerald-700">
              {text('designer.createWizard.crud.fieldsFound', { count: listFields.length })}
            </p>
          ) : null}
          <FormField label={t('designer.createWizard.crud.listBody')}>
            <UiRadioChoiceGroup
              ariaLabel={t('designer.createWizard.crud.listBody')}
              value={listBody}
              onChange={(value) => {
                const nextBody = parseCrudSetListBody(value);
                if (nextBody === 'kanban') {
                  const migrated = migrateCrudSetSpecForKanbanBody({ kanban, filterBar });
                  setKanban(migrated.kanban ?? kanban);
                  setFilterBar(migrated.filterBar ?? filterBar);
                  if (!pagination) {
                    setPagination(true);
                  }
                }
                setListBody(nextBody);
              }}
              options={CRUD_SET_LIST_BODY_KINDS.map((kind) => ({
                value: kind,
                label: t(`designer.createWizard.crud.listBody.${kind}`),
              }))}
            />
          </FormField>
          {listBody === 'kanban' ? (
            <CrudSetKanbanFields
              kanban={kanban}
              columns={columns}
              fieldOptions={listFields.map((item) => item.name)}
              onChange={setKanban}
            />
          ) : null}
          {listBody === 'map' ? (
            <p className={cn('ps-[4px] text-sm', TEXT_SECONDARY_CLASS)}>{t('designer.createWizard.crud.mapHint')}</p>
          ) : null}
          {listBody === 'grid' || listBody === 'tree-grid' ? (
          <CrudSetGridFields
            grid={grid}
            actions={actions}
            listBody={listBody}
            onGridChange={setGrid}
            onActionsChange={setActions}
          />
          ) : null}
          {listBody === 'grid' || listBody === 'kanban' ? (
            <FormSection title={t('designer.createWizard.crud.paging')} divided>
              <UiCheckbox
                size="sm"
                className={CHECK_ROW_CLASS}
                checked={pagination}
                onChange={(event) => setPagination(event.target.checked)}
              >
                {t('designer.createWizard.crud.pagination')}
              </UiCheckbox>
              {pagination ? (
                <CrudSetPagingFields
                  paging={paging}
                  onChange={setPaging}
                  footerSort={{
                    enabled: sorting.footer !== false,
                    onChange: (checked) => setSorting((current) => ({ ...current, footer: checked })),
                  }}
                />
              ) : null}
            </FormSection>
          ) : listBody === 'tree-grid' ? (
            <p className={cn('ps-[4px] text-sm', TEXT_SECONDARY_CLASS)}>{t('designer.createWizard.crud.treeGridHint')}</p>
          ) : null}
          <div className={CHECK_STACK_CLASS}>
            <UiCheckbox
              size="sm"
              className={CHECK_ROW_CLASS}
              checked={refreshEnabled}
              onChange={(event) => setRefreshEnabled(event.target.checked)}
            >
              {t('designer.createWizard.crud.refresh')}
            </UiCheckbox>
            {refreshEnabled ? (
              <UiCheckbox
                size="sm"
                className={CHECK_ROW_CLASS}
                checked={autoRefreshEnabled}
                onChange={(event) => setAutoRefreshEnabled(event.target.checked)}
              >
                {t('designer.createWizard.crud.autoRefresh')}
              </UiCheckbox>
            ) : null}
          </div>
        </FormSection>
      ) : null}

      {visibleStep === 2 ? (
        <FormSection title={t('designer.createWizard.step.columns.title')}>
          <SuggestionNote>{t('designer.createWizard.crud.note.columns')}</SuggestionNote>
          <CrudSetSortingFields
            sorting={sorting}
            columns={columns}
            showFooter={(listBody === 'grid' || listBody === 'kanban') && pagination}
            onChange={setSorting}
          />
          <div className="flex flex-col gap-3">
            <CrudSetColumnList
              columns={columns}
              enableColumnLayout={grid.enableColumnLayout === true}
              fieldOptions={listFields.map((item) => item.name)}
              suggestedFields={listFields.map((item) => item.name)}
              resolveFieldMeta={(name) => {
                const match = listFields.find((item) => item.name === name);
                return match
                  ? {
                    type: match.type,
                    format: match.format,
                    enum: match.enum,
                    itemType: match.itemType,
                  }
                  : undefined;
              }}
              onChange={(next) => {
                columnsTouchedRef.current = true;
                setColumns(withFieldSuggestions(columns, next, listFields));
              }}
            />
            {listFields.length === 0 ? (
              <p className={cn('ps-[4px] text-sm', TEXT_SECONDARY_CLASS)}>{t('designer.createWizard.crud.pickListFirst')}</p>
            ) : null}
          </div>
        </FormSection>
      ) : null}

      {visibleStep === CRUD_SET_WIZARD_FILTER_BAR_STEP_INDEX ? (
        <FormSection title={t('designer.createWizard.step.filterBar.title')}>
          <SuggestionNote>{t('designer.createWizard.crud.note.filterBar')}</SuggestionNote>
          <UiCheckbox
            size="sm"
            className={CHECK_ROW_CLASS}
            checked={filterBar.enabled !== false}
            onChange={(event) => {
              filterBarTouchedRef.current = true;
              setFilterBar((current) => ({ ...current, enabled: event.target.checked }));
            }}
          >
            {t('designer.createWizard.crud.includeFilterBar')}
          </UiCheckbox>
          {filterBar.enabled !== false ? (
            <>
          <div className={CHECK_STACK_CLASS}>
            <UiCheckbox
              size="sm"
              className={CHECK_ROW_CLASS}
              checked={filterBar.search !== false}
              onChange={(event) => {
                filterBarTouchedRef.current = true;
                setFilterBar((current) => ({ ...current, search: event.target.checked }));
              }}
            >
              {t('designer.createWizard.crud.search')}
            </UiCheckbox>
            {filterBar.search !== false ? (
              <UiCheckbox
                size="sm"
                className={CHECK_ROW_CLASS}
                checked={filterBar.searchClear !== false}
                onChange={(event) => {
                  filterBarTouchedRef.current = true;
                  setFilterBar((current) => ({ ...current, searchClear: event.target.checked }));
                }}
              >
                {t('designer.createWizard.crud.searchClear')}
              </UiCheckbox>
            ) : null}
          </div>
          <FormField label={t('designer.createWizard.crud.searchPlaceholder')}>
            <UiInput
              size="sm"
              autoDir={false}
              value={filterBar.searchPlaceholder ?? ''}
              onChange={(event) => {
                filterBarTouchedRef.current = true;
                setFilterBar((current) => ({ ...current, searchPlaceholder: event.target.value }));
              }}
              ariaLabel={t('designer.createWizard.crud.searchPlaceholder')}
            />
          </FormField>
          <div className="flex flex-col gap-3">
            {(filterBar.filters ?? []).map((filter, index) => (
              <FormSection
                key={filter.id}
                title={text('designer.createWizard.crud.filter.number', { number: index + 1 })}
                divided
                headerExtra={removeButton(
                  text('designer.createWizard.crud.filter.remove', { number: index + 1 }),
                  () => {
                    filterBarTouchedRef.current = true;
                    setFilterBar((current) => ({
                      ...current,
                      filters: (current.filters ?? []).filter((item) => item.id !== filter.id),
                    }));
                  },
                )}
              >
                <CrudSetFilterBarFilterFields
                  filter={filter}
                  fieldOptions={listFields.map((field) => field.name)}
                  onChange={(next) => {
                    filterBarTouchedRef.current = true;
                    setFilterBar((current) => ({
                      ...current,
                      filters: (current.filters ?? []).map((item) => (
                        item.id === filter.id ? next : item
                      )),
                    }));
                  }}
                />
              </FormSection>
            ))}
            <AppButton
              type="button"
              size="sm"
              intent="secondary"
              className="self-start"
              onClick={() => {
                filterBarTouchedRef.current = true;
                const used = new Set((filterBar.filters ?? []).map((item) => item.field));
                const nextField = listFields.find((field) => !used.has(field.name)) ?? listFields[0];
                const created: CrudSetFilterBarFilter = nextField
                  ? translateBooleanOptions(suggestCrudSetFilterFromField(nextField), t)
                  : {
                    id: newItemId('filter'),
                    field: '',
                    label: t('designer.createWizard.crud.filter.defaultLabel'),
                    controlType: 'select',
                    options: [],
                  };
                setFilterBar((current) => ({
                  ...current,
                  filters: [...(current.filters ?? []), created],
                }));
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('designer.createWizard.crud.filter.add')}
            </AppButton>
          </div>
            </>
          ) : null}
        </FormSection>
      ) : null}

      {visibleStep === CRUD_SET_WIZARD_CREATE_STEP_INDEX ? (
        <FormSection title={t('designer.createWizard.step.create.title')}>
          <SuggestionNote>{t('designer.createWizard.crud.note.create')}</SuggestionNote>
          <UiCheckbox
            size="sm"
            className={CHECK_ROW_CLASS}
            checked={includeCreate}
            onChange={(event) => setIncludeCreate(event.target.checked)}
          >
            {t('designer.createWizard.crud.includeCreate')}
          </UiCheckbox>
          {includeCreate ? (
          <div className="flex flex-col gap-3">
            {creates.length >= 2 ? (
              <FormField label={t('designer.createWizard.crud.createLayout')}>
                <UiSelect
                  size="sm"
                  value={createLayout}
                  onChange={(event) => {
                    if (isCrudSetCreateLayout(event.target.value)) {
                      setCreateLayout(event.target.value);
                    }
                  }}
                  ariaLabel={t('designer.createWizard.crud.createLayout')}
                >
                  {CRUD_SET_CREATE_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>{t(`designer.createWizard.crud.createLayout.${layout}`)}</option>
                  ))}
                </UiSelect>
              </FormField>
            ) : null}
            {creates.map((create, index) => (
              <FormSection
                key={create.id}
                title={text('designer.createWizard.crud.create.number', { number: index + 1 })}
                divided
                headerExtra={removeButton(
                  text('designer.createWizard.crud.create.remove', { number: index + 1 }),
                  () => setCreates((prev) => prev.filter((item) => item.id !== create.id)),
                )}
              >
                <FormField label={t('designer.createWizard.crud.toolbarLabel')} required>
                  <UiInput
                    size="sm"
                    autoDir={false}
                    value={create.label}
                    onChange={(event) => setCreates((prev) => prev.map((item) => (
                      item.id === create.id ? { ...item, label: event.target.value } : item
                    )))}
                    ariaLabel={t('designer.createWizard.crud.toolbarLabel')}
                  />
                </FormField>
                <FormField label={t('designer.createWizard.crud.createApi')} required>
                  <BindingApiEndpointPicker
                    value={create.endpointId}
                    method="POST"
                    onChange={(path) => setCreates((prev) => prev.map((item) => (
                      item.id === create.id ? { ...item, endpointId: path } : item
                    )))}
                    onMethodChange={() => undefined}
                    methodFilter={['POST']}
                  />
                </FormField>
                <FormField label={t('designer.createWizard.crud.purpose')}>
                  <UiInput
                    size="sm"
                    autoDir={false}
                    value={create.purpose ?? ''}
                    onChange={(event) => setCreates((prev) => prev.map((item) => (
                      item.id === create.id ? { ...item, purpose: event.target.value } : item
                    )))}
                    ariaLabel={t('designer.createWizard.crud.purpose')}
                  />
                </FormField>
                <FieldChecklist
                  fields={listFields}
                  selected={create.acceptedFields}
                  ariaLabel={t('designer.createWizard.crud.acceptedFields')}
                  onChange={(next) => setCreates((prev) => prev.map((item) => (
                    item.id === create.id ? { ...item, acceptedFields: next } : item
                  )))}
                />
              </FormSection>
            ))}
            <AppButton
              type="button"
              size="sm"
              intent="secondary"
              className="self-start"
              onClick={() => setCreates((prev) => [...prev, {
                id: newItemId('create'),
                label: t('designer.createWizard.crud.create.defaultLabel'),
                endpointId: '',
                acceptedFields: [],
              }])}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('designer.createWizard.crud.create.add')}
            </AppButton>
          </div>
          ) : null}
        </FormSection>
      ) : null}

      {visibleStep === CRUD_SET_WIZARD_PATCH_STEP_INDEX ? (
        <FormSection title={t('designer.createWizard.step.patch.title')}>
          <SuggestionNote>{t('designer.createWizard.crud.note.patch')}</SuggestionNote>
          <UiCheckbox
            size="sm"
            className={CHECK_ROW_CLASS}
            checked={includePatches}
            onChange={(event) => setIncludePatches(event.target.checked)}
          >
            {t('designer.createWizard.crud.includePatches')}
          </UiCheckbox>
          {includePatches ? (
          <div className="flex flex-col gap-3">
            {patches.map((patch, index) => (
              <FormSection
                key={patch.id}
                title={text('designer.createWizard.crud.patch.number', { number: index + 1 })}
                divided
                headerExtra={removeButton(
                  text('designer.createWizard.crud.patch.remove', { number: index + 1 }),
                  () => setPatches((prev) => prev.filter((item) => item.id !== patch.id)),
                )}
              >
                <FormField label={t('designer.createWizard.crud.label')} required>
                  <UiInput
                    size="sm"
                    autoDir={false}
                    value={patch.label}
                    onChange={(event) => setPatches((prev) => prev.map((item) => (
                      item.id === patch.id ? { ...item, label: event.target.value } : item
                    )))}
                    ariaLabel={t('designer.createWizard.crud.label')}
                  />
                </FormField>
                <FormField label={t('designer.createWizard.crud.patchApi')} required>
                  <BindingApiEndpointPicker
                    value={patch.endpointId}
                    method="PATCH"
                    onChange={(path) => setPatches((prev) => prev.map((item) => (
                      item.id === patch.id ? { ...item, endpointId: path } : item
                    )))}
                    onMethodChange={() => undefined}
                    methodFilter={['PATCH', 'PUT']}
                  />
                </FormField>
                <FormField label={t('designer.createWizard.crud.kind')}>
                  <UiSelect
                    size="sm"
                    value={patch.kind}
                    onChange={(event) => setPatches((prev) => prev.map((item) => (
                      item.id === patch.id ? { ...item, kind: event.target.value as CrudSetPatchKind } : item
                    )))}
                    ariaLabel={t('designer.createWizard.crud.kind')}
                  >
                    <option value="content">{t('designer.createWizard.crud.kind.content')}</option>
                    <option value="purpose">{t('designer.createWizard.crud.kind.purpose')}</option>
                  </UiSelect>
                </FormField>
                <FormField label={t('designer.createWizard.crud.interaction')}>
                  <UiSelect
                    size="sm"
                    value={patch.interaction ?? 'form'}
                    onChange={(event) => setPatches((prev) => prev.map((item) => (
                      item.id === patch.id
                        ? { ...item, interaction: event.target.value as CrudSetPatchInteraction }
                        : item
                    )))}
                    ariaLabel={t('designer.createWizard.crud.interaction')}
                  >
                    <option value="form">{t('designer.createWizard.crud.interaction.form')}</option>
                    <option value="boolean-toggle">{t('designer.createWizard.crud.interaction.toggle')}</option>
                  </UiSelect>
                </FormField>
                {(patch.interaction ?? 'form') === 'boolean-toggle' ? (
                  <>
                    <FormField label={t('designer.createWizard.crud.booleanField')}>
                      <UiSelect
                        size="sm"
                        value={patch.acceptedFields[0] ?? ''}
                        onChange={(event) => setPatches((prev) => prev.map((item) => (
                          item.id === patch.id ? { ...item, acceptedFields: event.target.value ? [event.target.value] : [] } : item
                        )))}
                        ariaLabel={t('designer.createWizard.crud.booleanField')}
                        placeholder={t('designer.createWizard.crud.selectField')}
                      >
                        <option value="">{t('designer.createWizard.crud.selectField')}</option>
                        {(booleanFields.length > 0 ? booleanFields : listFields).map((field) => (
                          <option key={field.name} value={field.name}>{field.name}</option>
                        ))}
                      </UiSelect>
                    </FormField>
                    <UiCheckbox
                      size="sm"
                      className={CHECK_ROW_CLASS}
                      checked={patch.toggleConfirm === true}
                      onChange={(event) => setPatches((prev) => prev.map((item) => (
                        item.id === patch.id ? { ...item, toggleConfirm: event.target.checked } : item
                      )))}
                    >
                      {t('designer.createWizard.crud.confirmFirst')}
                    </UiCheckbox>
                  </>
                ) : (
                  <FieldChecklist
                    fields={listFields}
                    selected={patch.acceptedFields}
                    ariaLabel={t('designer.createWizard.crud.acceptedFields')}
                    onChange={(next) => setPatches((prev) => prev.map((item) => (
                      item.id === patch.id ? { ...item, acceptedFields: next } : item
                    )))}
                  />
                )}
                <FormField label={t('designer.createWizard.crud.openFrom')}>
                  <UiSelect
                    size="sm"
                    value={
                      patch.openFromColumnId === CRUD_SET_PATCH_OPEN_FROM_ACTIONS
                        ? CRUD_SET_PATCH_OPEN_FROM_ACTIONS
                        : (patch.openFromColumnId ?? '')
                    }
                    onChange={(event) => setPatches((prev) => prev.map((item) => (
                      item.id === patch.id ? {
                        ...item,
                        openFromColumnId: event.target.value === CRUD_SET_PATCH_OPEN_FROM_ACTIONS
                          ? CRUD_SET_PATCH_OPEN_FROM_ACTIONS
                          : (event.target.value.trim() || undefined),
                      } : item
                    )))}
                    ariaLabel={t('designer.createWizard.crud.openFrom')}
                    placeholder={t('designer.createWizard.crud.openFrom.auto')}
                  >
                    <option value="">{t('designer.createWizard.crud.openFrom.auto')}</option>
                    <option value={CRUD_SET_PATCH_OPEN_FROM_ACTIONS}>{t('designer.createWizard.crud.openFrom.actions')}</option>
                    {columns.map((column) => (
                      <option key={crudSetColumnId(column)} value={crudSetColumnId(column)}>
                        {column.label || column.field}
                      </option>
                    ))}
                  </UiSelect>
                </FormField>
              </FormSection>
            ))}
            <AppButton
              type="button"
              size="sm"
              intent="secondary"
              className="self-start"
              onClick={() => setPatches((prev) => [...prev, {
                id: newItemId('patch'),
                label: t('designer.createWizard.crud.patch.defaultLabel'),
                endpointId: '',
                kind: prev.some((item) => item.kind === 'content') ? 'purpose' : 'content',
                acceptedFields: [],
                interaction: 'form',
              }])}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('designer.createWizard.crud.patch.add')}
            </AppButton>
          </div>
          ) : null}
        </FormSection>
      ) : null}

      {visibleStep === CRUD_SET_WIZARD_DELETE_STEP_INDEX ? (
        <FormSection title={t('designer.createWizard.step.delete.title')}>
          <SuggestionNote>{t('designer.createWizard.crud.note.delete')}</SuggestionNote>
          <UiCheckbox
            size="sm"
            className={CHECK_ROW_CLASS}
            checked={includeDelete}
            onChange={(event) => setIncludeDelete(event.target.checked)}
          >
            {t('designer.createWizard.crud.includeDelete')}
          </UiCheckbox>
          {includeDelete ? (
            <FormField label={t('designer.createWizard.crud.deleteApi')} required>
              <BindingApiEndpointPicker
                value={deletePath}
                method={deleteMethod}
                onChange={setDeletePath}
                onMethodChange={setDeleteMethod}
                methodFilter={['DELETE']}
              />
            </FormField>
          ) : null}
          <FormField label={t('designer.createWizard.crud.readOne')} required={needsReadOne}>
            <BindingApiEndpointPicker
              value={readOnePath}
              method={readOneMethod}
              onChange={setReadOnePath}
              onMethodChange={setReadOneMethod}
              methodFilter={['GET']}
            />
          </FormField>
        </FormSection>
      ) : null}

      {visibleStep === CRUD_SET_WIZARD_EXPORT_STEP_INDEX ? (
        <div className="flex flex-col gap-1">
        <FormSection title={t('designer.createWizard.step.export.title')}>
          <SuggestionNote>{t('designer.createWizard.crud.note.export')}</SuggestionNote>
          <UiCheckbox
            size="sm"
            className={CHECK_ROW_CLASS}
            checked={exportEnabled}
            onChange={(event) => setExportEnabled(event.target.checked)}
          >
            {t('designer.createWizard.crud.includeExport')}
          </UiCheckbox>
          {exportEnabled ? (
            <>
              <FormField
                label={t('designer.createWizard.crud.formats')}
                hint={t('designer.createWizard.crud.formatsHint')}
              >
                <div className="flex flex-col gap-1" role="group" aria-label={t('designer.createWizard.crud.formats')}>
                  {CRUD_SET_EXPORT_FORMATS.map((format) => (
                    <UiCheckbox
                      key={format}
                      size="sm"
                      className={CHECK_ROW_CLASS}
                      checked={exportFormats.includes(format)}
                      onChange={(event) => {
                        const next = toggleCrudSetExportFormat(exportFormats, format, event.target.checked);
                        setExportFormats(next);
                        if (!next.includes(exportFormat)) {
                          setExportFormat(next[0] ?? 'xlsx');
                        }
                      }}
                    >
                      {t(`designer.createWizard.crud.format.${format}`)}
                    </UiCheckbox>
                  ))}
                </div>
              </FormField>
              {exportFormats.length > 1 ? (
                <FormField label={t('designer.createWizard.crud.defaultFormat')}>
                  <UiSelect
                    size="sm"
                    value={exportFormats.includes(exportFormat) ? exportFormat : exportFormats[0]}
                    onChange={(event) => setExportFormat(event.target.value === 'csv' ? 'csv' : 'xlsx')}
                    ariaLabel={t('designer.createWizard.crud.defaultFormat')}
                  >
                    {exportFormats.map((format) => (
                      <option key={format} value={format}>{t(`designer.createWizard.crud.format.${format}`)}</option>
                    ))}
                  </UiSelect>
                </FormField>
              ) : null}
              <UiCheckbox
                size="sm"
                className={CHECK_ROW_CLASS}
                checked={exportIncludeHeader}
                onChange={(event) => setExportIncludeHeader(event.target.checked)}
              >
                {t('designer.createWizard.crud.includeHeader')}
              </UiCheckbox>
            </>
          ) : null}
        </FormSection>
        <FormSection title={t('designer.createWizard.crud.dialogs')} divided>
          <SuggestionNote>{t('designer.createWizard.crud.note.dialogs')}</SuggestionNote>
          <CrudSetDialogFields dialogs={dialogs} onChange={setDialogs} />
        </FormSection>
        </div>
      ) : null}

    </div>
  );
});

CreateCrudSetWizardSteps.displayName = 'CreateCrudSetWizardSteps';
