import { useMemo, useState } from 'react';
import { useSettingsIdentityProvidersOverlayDeepLink } from '../../hooks/useSettingsIdentityProvidersOverlayDeepLink';
import type { IdentityProviderConfig, IdentityProviderPublicConfig } from '../../../../shared/api/contracts/auth/identityProviders';
import { assertMutationAccepted, formatDeleteErrorMessage } from '../../../../shared/api/mutationErrorMessage';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  useCreateIdentityProviderMutation,
  useIdentityProvidersQuery,
  useTestIdentityProviderMutation,
  useUpdateIdentityProviderMutation,
} from '../../../../shared/api/queries/identityProviders';
import type { IdentityProviderTestResult } from './IdentityProviderFormModal';
import {
  BUILTIN_IDENTITY_PROVIDER_CATALOG,
  buildDefaultIdentityProviderRedirectUri,
  EMPTY_IDENTITY_PROVIDER_FORM,
  type BuiltinIdentityProviderCatalogEntry,
} from './constants';

type ToastState = { type: 'success' | 'error'; text: string } | null;

type IdentityProviderCatalogRow = BuiltinIdentityProviderCatalogEntry & {
  config: IdentityProviderPublicConfig | null;
};

const OIDC_KINDS = new Set(['microsoft-oauth', 'oidc-generic']);

/** Returns the translation key of the first problem. */
const validateForm = (form: IdentityProviderConfig, mode: 'create' | 'edit'): string | null => {
  if (!form.id.trim()) return 'settings.forms.identity.form.idRequired';
  if (!/^[a-z][a-z0-9-]{2,63}$/.test(form.id.trim())) {
    return 'settings.forms.identity.form.idInvalid';
  }
  if (!form.label.trim()) return 'settings.forms.identity.form.labelRequired';
  if (!form.clientId?.trim()) return 'settings.forms.identity.form.clientIdRequired';
  if (!form.redirectUri?.trim()) return 'settings.forms.identity.form.redirectUriRequired';
  if (OIDC_KINDS.has(form.kind) && !form.issuerUrl?.trim()) {
    return 'settings.forms.identity.form.issuerUrlRequired';
  }
  if (mode === 'create' && !form.clientSecret?.trim()) return 'settings.forms.identity.form.clientSecretRequired';
  return null;
};

export function useIdentityProvidersSection(options?: { enabled?: boolean }) {
  const t = useSettingsFormT();
  const enabled = options?.enabled ?? true;
  const providersQuery = useIdentityProvidersQuery(enabled);
  const createMutation = useCreateIdentityProviderMutation();
  const updateMutation = useUpdateIdentityProviderMutation();
  const testMutation = useTestIdentityProviderMutation();

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [form, setForm] = useState<IdentityProviderConfig>(EMPTY_IDENTITY_PROVIDER_FORM);
  const [formError, setFormError] = useState('');
  const [testResult, setTestResult] = useState<IdentityProviderTestResult | null>(null);
  const [toast, setToast] = useState<ToastState>(null);

  const rows = useMemo((): IdentityProviderCatalogRow[] => {
    const savedByKind = new Map(
      (providersQuery.data ?? []).map((item) => [item.kind, item] as const),
    );
    return BUILTIN_IDENTITY_PROVIDER_CATALOG.map((entry) => ({
      ...entry,
      config: savedByKind.get(entry.kind) ?? null,
    }));
  }, [providersQuery.data]);

  const openConfigModal = (row: IdentityProviderCatalogRow) => {
    if (row.config) {
      setFormMode('edit');
      setForm({
        ...row.config,
        clientSecret: row.config.hasClientSecret ? row.config.clientSecret : '',
      });
    } else {
      setFormMode('create');
      setForm({
        ...EMPTY_IDENTITY_PROVIDER_FORM,
        id: row.defaultId,
        kind: row.kind,
        label: row.label,
        redirectUri: buildDefaultIdentityProviderRedirectUri(row.defaultId),
        issuerUrl: row.kind === 'microsoft-oauth'
          ? 'https://login.microsoftonline.com/common/v2.0'
          : '',
      });
    }
    setFormError('');
    setTestResult(null);
    setFormOpen(true);
  };

  const closeFormModal = () => {
    setFormOpen(false);
    setFormError('');
    setTestResult(null);
  };

  const saveForm = async () => {
    const validationError = validateForm(form, formMode);
    if (validationError) {
      setFormError(t(validationError));
      return;
    }

    setFormError('');
    setTestResult(null);
    try {
      if (formMode === 'create') {
        const { data, response } = await createMutation.mutateAsync(form);
        assertMutationAccepted(data, response, 'Failed to create identity provider.');
        setToast({ type: 'success', text: t('settings.forms.identity.toast.created') });
      } else {
        const { data, response } = await updateMutation.mutateAsync({ id: form.id, payload: form });
        assertMutationAccepted(data, response, 'Failed to update identity provider.');
        setToast({ type: 'success', text: t('settings.forms.identity.toast.saved') });
      }
      closeFormModal();
    } catch (error) {
      setFormError(formatDeleteErrorMessage(error, t, 'settings.dialog.saveFailed'));
    }
  };

  const testConnection = async () => {
    if (formMode !== 'edit' || !form.id.trim()) return;
    setTestResult(null);
    try {
      const { data } = await testMutation.mutateAsync(form.id);
      const payload = data as { success?: boolean; message?: string };
      const ok = payload.success === true;
      setTestResult({
        ok,
        text: payload.message || t(ok ? 'settings.dialog.testOk' : 'settings.dialog.testFailed'),
      });
    } catch (error) {
      setTestResult({ ok: false, text: formatDeleteErrorMessage(error, t, 'settings.dialog.testFailed') });
    }
  };

  useSettingsIdentityProvidersOverlayDeepLink({
    enabled: enabled && !providersQuery.isLoading,
    formOpen,
    activeKind: formOpen ? form.kind : null,
    providerKinds: rows.map((row) => row.kind),
    openConfigByKind: (kind) => {
      const row = rows.find((item) => item.kind === kind);
      if (row) {
        openConfigModal(row);
      }
    },
  });

  return {
    providersQuery,
    rows,
    formOpen,
    formMode,
    form,
    setForm,
    formError,
    toast,
    isSaving: createMutation.isPending || updateMutation.isPending,
    isTesting: testMutation.isPending,
    testResult,
    openConfigModal,
    closeFormModal,
    saveForm,
    testConnection,
  };
}

export type IdentityProvidersSectionModel = ReturnType<typeof useIdentityProvidersSection>;
