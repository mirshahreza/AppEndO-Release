import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useOptionalPortal } from '../../../app/platform/PortalContext';
import { usePlatformMount } from '../../../app/platform/PlatformMountContext';
import {
  DataSourceType,
  type DataSourceFormState,
  type DataSourceRecord,
  type ReadOnlyAccessTestResult,
} from '../../../shared/api/contracts/data-sources/types';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { assertMutationAccepted, formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import {
  requestRemoveDataSourceReadOnlyAccess,
  requestSaveDataSourceReadOnlyAccess,
  requestTestAllDataSources,
  requestTestDataSourceById,
  requestTestDataSourceReadOnlyAccess,
  requestTestDataSourceDraft,
  useCreateDataSourceMutation,
  useDataSourcesQuery,
  useDeleteDataSourceMutation,
  useUpdateDataSourceMutation,
} from '../../../shared/api/queries/data-sources';
import { DEFAULT_FORM, TEST_REQUEST_TIMEOUT_MS } from '../constants';
import {
  buildDataSourcesListRelativePath,
  isUnknownDataSourcesNestedPath,
} from '../dataSourcesRoute';
import {
  buildSavePayload,
  buildTestDraftPayload,
  formToEditState,
  getDefaultFormByType,
  getMutationError,
  getReadableErrorMessage,
} from '../utils';

/** #31 decision 15 — the read-only login of the assistant, as edited in the data source dialog. */
export type ReadOnlyAccessFormState = {
  enabled: boolean;
  username: string;
  /** Empty keeps the saved password. */
  password: string;
  /** Comma-separated schema names. */
  allowedSchemas: string;
  configured: boolean;
  hasPassword: boolean;
};

/** Result of the last save or test, shown inside the data source dialog until the next attempt. */
export type DataSourceFormFeedback = { type: 'success' | 'error'; message: string };

const EMPTY_READ_ONLY_FORM: ReadOnlyAccessFormState = {
  enabled: false,
  username: '',
  password: '',
  allowedSchemas: '',
  configured: false,
  hasPassword: false,
};

const READ_ONLY_ACCESS_TYPES = new Set<DataSourceType>([
  DataSourceType.SQL_SERVER,
  DataSourceType.POSTGRES,
  DataSourceType.MYSQL,
  DataSourceType.ORACLE,
]);

const toReadOnlyForm = (item: DataSourceRecord): ReadOnlyAccessFormState => {
  const access = item.readOnlyAccess;
  if (!access?.configured) return EMPTY_READ_ONLY_FORM;
  return {
    enabled: true,
    username: access.username,
    password: '',
    allowedSchemas: access.allowedSchemas.join(', '),
    configured: true,
    hasPassword: access.hasPassword,
  };
};

const splitSchemas = (value: string): string[] => value
  .split(/[,\n]/)
  .map((schema) => schema.trim())
  .filter(Boolean);

export function useDataSourcesPage() {
  const t = useOptionalCultureT();
  const navigate = useNavigate();
  const location = useLocation();
  const { mountId, toMountPath } = usePlatformMount();
  const application = useOptionalPortal();
  const routeParamSuffix = useParams()['*'];
  const applicationSuffix = application?.pageRemainderPath.replace(/^\/+/, '') || undefined;
  const pathSuffix = applicationSuffix ?? routeParamSuffix;
  const listQuery = useDataSourcesQuery();
  const createMutation = useCreateDataSourceMutation();
  const updateMutation = useUpdateDataSourceMutation();
  const deleteMutation = useDeleteDataSourceMutation();

  const items = listQuery.data?.items ?? [];
  const listError = listQuery.data?.error ?? null;
  const loading = listQuery.isLoading;
  const isRefreshingList = listQuery.isFetching && !listQuery.isLoading;
  const isError = Boolean(listError);
  const listLoadError = listError;

  const [submitting, setSubmitting] = useState(false);
  const [testingAll, setTestingAll] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testingDraft, setTestingDraft] = useState(false);
  const [form, setForm] = useState<DataSourceFormState>(DEFAULT_FORM);
  const [preferredCreateType, setPreferredCreateType] = useState<DataSourceType>(DataSourceType.SQL_SERVER);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DataSourceRecord | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [formFeedback, setFormFeedback] = useState<DataSourceFormFeedback | null>(null);
  const [readOnlyForm, setReadOnlyForm] = useState<ReadOnlyAccessFormState>(EMPTY_READ_ONLY_FORM);
  const [readOnlyDirty, setReadOnlyDirty] = useState(false);
  const [testingReadOnly, setTestingReadOnly] = useState(false);
  const [readOnlyTestResult, setReadOnlyTestResult] = useState<ReadOnlyAccessTestResult | null>(null);

  const updateReadOnlyForm = useCallback((patch: Partial<ReadOnlyAccessFormState>) => {
    setReadOnlyForm((prev) => ({ ...prev, ...patch }));
    setReadOnlyDirty(true);
    setReadOnlyTestResult(null);
  }, []);

  const showFormError = (message: string) => setFormFeedback({ type: 'error', message });

  const resetReadOnlyForm = (next: ReadOnlyAccessFormState) => {
    setReadOnlyForm(next);
    setReadOnlyDirty(false);
    setReadOnlyTestResult(null);
  };

  const typeOptions = useMemo(() => {
    const options = Object.values(DataSourceType).filter(
      (type) => type !== DataSourceType.SQLITE,
    );
    const orderedPriority: DataSourceType[] = [
      DataSourceType.SQL_SERVER,
      DataSourceType.POSTGRES,
      DataSourceType.MYSQL,
      DataSourceType.ORACLE,
    ];

    return [
      ...orderedPriority,
      ...options.filter((type) => !orderedPriority.includes(type as DataSourceType)),
    ];
  }, []);

  const isSqlite = form.type === DataSourceType.SQLITE;
  const isSqlServer = form.type === DataSourceType.SQL_SERVER;
  const isAnalytics = form.type === DataSourceType.OLAP_BRIDGE
    || form.type === DataSourceType.MONGODB_ANALYTICS
    || form.type === DataSourceType.ELASTICSEARCH_ANALYTICS;

  const showHost = !isSqlite;
  const showPort = !isSqlite;
  const showUsername = !isSqlite;
  const showPassword = !isSqlite;
  const showDatabase = !isAnalytics || form.type === DataSourceType.MONGODB_ANALYTICS;

  useEffect(() => {
    if (listError) {
      setError(listError);
    }
  }, [listError]);

  useEffect(() => {
    if (listQuery.isLoading) {
      return;
    }

    const unknownNested = isUnknownDataSourcesNestedPath(pathSuffix)
      || isUnknownDataSourcesNestedPath(location.pathname);
    if (unknownNested) {
      navigate(toMountPath(buildDataSourcesListRelativePath(mountId)), { replace: true });
    }
  }, [
    listQuery.isLoading,
    location.pathname,
    mountId,
    navigate,
    pathSuffix,
    toMountPath,
  ]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(''), 4500);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = window.setTimeout(() => setSuccessMessage(''), 3500);
    return () => window.clearTimeout(timer);
  }, [successMessage]);

  const refreshList = useCallback(async (options?: { preserveFeedback?: boolean }) => {
    if (!options?.preserveFeedback) {
      setError('');
    }
    await listQuery.refetch();
  }, [listQuery]);

  const openCreateDialog = (type: DataSourceType = preferredCreateType) => {
    setEditingId(null);
    setPreferredCreateType(type);
    setForm(getDefaultFormByType(type));
    resetReadOnlyForm(EMPTY_READ_ONLY_FORM);
    setError('');
    setSuccessMessage('');
    setFormFeedback(null);
    setIsDialogOpen(true);
  };

  const openEditDialog = (item: DataSourceRecord) => {
    setEditingId(item.id);
    setForm(formToEditState(item));
    resetReadOnlyForm(toReadOnlyForm(item));
    setError('');
    setSuccessMessage('');
    setFormFeedback(null);
    setIsDialogOpen(true);
  };

  const closeDialog = () => setIsDialogOpen(false);

  const supportsReadOnlyAccess = READ_ONLY_ACCESS_TYPES.has(form.type);

  /** Saves or removes the read-only login after the data source itself is saved. */
  const syncReadOnlyAccess = async (id: string) => {
    if (!readOnlyDirty || !supportsReadOnlyAccess) return;
    if (readOnlyForm.enabled) {
      const { data, response } = await requestSaveDataSourceReadOnlyAccess(id, {
        username: readOnlyForm.username.trim(),
        password: readOnlyForm.password,
        allowedSchemas: splitSchemas(readOnlyForm.allowedSchemas),
      });
      const mutationError = getMutationError(data, t('dataSources.readOnlyAccess.error.save'));
      if (mutationError || !response.ok) {
        throw new Error(mutationError || t('dataSources.readOnlyAccess.error.save'));
      }
      return;
    }
    if (readOnlyForm.configured) {
      const { data, response } = await requestRemoveDataSourceReadOnlyAccess(id);
      const mutationError = getMutationError(data, t('dataSources.readOnlyAccess.error.save'));
      if (mutationError || !response.ok) {
        throw new Error(mutationError || t('dataSources.readOnlyAccess.error.save'));
      }
    }
  };

  const testReadOnlyAccess = async () => {
    if (!editingId) return;
    setTestingReadOnly(true);
    setReadOnlyTestResult(null);
    setFormFeedback(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), TEST_REQUEST_TIMEOUT_MS);
    try {
      const { data, response } = await requestTestDataSourceReadOnlyAccess(editingId, {
        username: readOnlyForm.username.trim(),
        password: readOnlyForm.password,
        allowedSchemas: splitSchemas(readOnlyForm.allowedSchemas),
      }, controller.signal);
      if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('dataSources.readOnlyAccess.error.test'));
      }
      setReadOnlyTestResult(data);
    } catch (caught) {
      showFormError(getReadableErrorMessage(caught, t('dataSources.readOnlyAccess.error.test'), t));
    } finally {
      window.clearTimeout(timeoutId);
      setTestingReadOnly(false);
    }
  };

  const saveDataSource = async () => {
    if (!form.name.trim()) {
      showFormError(t('dataSources.error.nameRequired'));
      return;
    }

    setSubmitting(true);
    setFormFeedback(null);
    try {
      const payload = buildSavePayload(form);

      if (editingId) {
        const { data, response } = await updateMutation.mutateAsync({ id: editingId, payload });
        const mutationError = getMutationError(data, t('dataSources.error.save'));
        if (mutationError || !response.ok) {
          throw new Error(mutationError || t('dataSources.error.save'));
        }
        await syncReadOnlyAccess(editingId);
      } else {
        const { data, response } = await createMutation.mutateAsync(payload);
        const mutationError = getMutationError(data, t('dataSources.error.save'));
        if (mutationError || !response.ok) {
          throw new Error(mutationError || t('dataSources.error.save'));
        }
      }

      setForm(DEFAULT_FORM);
      setEditingId(null);
      setIsDialogOpen(false);
      await refreshList();
    } catch (caught) {
      showFormError(formatDeleteErrorMessage(caught, t, 'dataSources.form.saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const testDraftConnectivity = async () => {
    setTestingDraft(true);
    setFormFeedback(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), TEST_REQUEST_TIMEOUT_MS);

    try {
      const { data, response } = await requestTestDataSourceDraft(buildTestDraftPayload(form), controller.signal);
      if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('dataSources.test.draftFailed'));
      }

      if (data?.status === 'connected') {
        setFormFeedback({
          type: 'success',
          message: `${t('dataSources.test.draftReachable')} ${data?.message || ''}`.trim(),
        });
      } else {
        showFormError(`${t('dataSources.test.draftUnreachable')} ${data?.message || ''}`.trim());
      }
    } catch (caught) {
      showFormError(getReadableErrorMessage(caught, t('dataSources.test.draftFailed'), t));
    } finally {
      window.clearTimeout(timeoutId);
      setTestingDraft(false);
    }
  };

  const openDeleteConfirm = (item: DataSourceRecord) => {
    if (item.isDefault) {
      setError(t('dataSources.error.defaultCannotDelete'));
      return;
    }
    setDeleteError(null);
    setDeleteTarget(item);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (items.find((item) => item.id === deleteTarget.id)?.isDefault) {
      setDeleteError(t('dataSources.error.defaultCannotDelete'));
      return;
    }

    setError('');
    setSuccessMessage('');
    setDeleteError(null);
    try {
      const { data, response } = await deleteMutation.mutateAsync(deleteTarget.id);
      assertMutationAccepted(data, response, 'Failed to delete data source.');
    } catch (caught) {
      setDeleteError(formatDeleteErrorMessage(caught, t, 'dataSources.error.delete'));
      return;
    }
    setDeleteTarget(null);
    await refreshList();
  };

  const cancelDelete = () => setDeleteTarget(null);

  const testConnectivity = async (id: string) => {
    setTestingId(id);
    setError('');
    setSuccessMessage('');
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), TEST_REQUEST_TIMEOUT_MS);
    try {
      const { data, response } = await requestTestDataSourceById(id, controller.signal);
      if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('dataSources.test.failed'));
      }

      const sourceName = items.find((item) => item.id === id)?.name || t('dataSources.test.fallbackName');
      if (data?.status === 'connected') {
        setSuccessMessage(`${t('dataSources.test.reachable').replace('{name}', sourceName)} ${data?.message || ''}`.trim());
      } else {
        setError(`${t('dataSources.test.unreachable').replace('{name}', sourceName)} ${data?.message || ''}`.trim());
      }
      await refreshList({ preserveFeedback: true });
    } catch (caught) {
      setError(getReadableErrorMessage(caught, t('dataSources.test.failed'), t));
      setSuccessMessage('');
    } finally {
      window.clearTimeout(timeoutId);
      setTestingId(null);
    }
  };

  const testConnectivityAll = async () => {
    setTestingAll(true);
    setError('');
    setSuccessMessage('');
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), TEST_REQUEST_TIMEOUT_MS);
    try {
      const { data, response } = await requestTestAllDataSources(controller.signal);
      if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('dataSources.test.allFailed'));
      }

      const results = Array.isArray(data?.items) ? data.items : [];
      const total = results.length;
      const connected = results.filter((item) => item?.status === 'connected').length;
      const unavailable = total - connected;

      if (unavailable === 0) {
        setSuccessMessage(
          t('dataSources.test.allReachable')
            .replace('{connected}', String(connected))
            .replace('{total}', String(total)),
        );
      } else {
        setError(
          t('dataSources.test.allPartial')
            .replace('{connected}', String(connected))
            .replace('{total}', String(total))
            .replace('{unavailable}', String(unavailable)),
        );
      }

      await refreshList({ preserveFeedback: true });
    } catch (caught) {
      setError(getReadableErrorMessage(caught, t('dataSources.test.allFailed'), t));
      setSuccessMessage('');
    } finally {
      window.clearTimeout(timeoutId);
      setTestingAll(false);
    }
  };

  const dismissError = () => setError('');
  const dismissSuccess = () => setSuccessMessage('');

  return {
    typeOptions,
    items,
    isError,
    listLoadError,
    isRetryingList: isRefreshingList,
    loading,
    submitting,
    testingAll,
    testingId,
    testingDraft,
    form,
    setForm,
    editingId,
    isDialogOpen,
    deleteTarget,
    deleteError,
    isDeleting: deleteMutation.isPending,
    error,
    successMessage,
    formFeedback,
    isSqlite,
    isSqlServer,
    showHost,
    showPort,
    showUsername,
    showPassword,
    showDatabase,
    refreshList,
    openCreateDialog,
    openEditDialog,
    closeDialog,
    saveDataSource,
    testDraftConnectivity,
    supportsReadOnlyAccess,
    readOnlyForm,
    updateReadOnlyForm,
    testingReadOnly,
    readOnlyTestResult,
    testReadOnlyAccess,
    openDeleteConfirm,
    confirmDelete,
    cancelDelete,
    testConnectivity,
    testConnectivityAll,
    dismissError,
    dismissSuccess,
  };
}

export type DataSourcesPageModel = ReturnType<typeof useDataSourcesPage>;
