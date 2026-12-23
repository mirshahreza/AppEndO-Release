import React, { useCallback, useEffect, useMemo, useState, type UIEvent } from 'react';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { useCollapsingListToolbar } from '../../../shared/lib/useCollapsingListToolbar';
import {
  useCreateRoleMutation,
  useDeleteRoleMutation,
  useRolesListQuery,
  useUpdateRoleMutation,
} from '../../../shared/api/queries/roles';
import {
  buildAttributeValuesPayload,
  fetchRoleAttributes,
  useUpdateRoleAttributesMutation,
} from '../../../shared/api/queries/attributeValues';
import {
  useReplaceRoleMcpGrantsMutation,
} from '../../../shared/api/queries/aiMcpAccess';
import { useEntityFunctionAccessModalState } from '../../../shared/ui/EntityFunctionAccessModal';
import type { RoleMcpGrantInput } from '../../../shared/api/contracts/ai/mcpAccess';
import { formatQueryError } from '../../../shared/api/client';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { usePersistedListFilters } from '../../../shared/lib/usePersistedListPreferences';
import {
  EMPTY_ROLE_FORM,
} from '../constants';
import { useCultureT } from '../../../core/culture/CultureContext';
import { createRoleGridColumns, createRoleGridRowActions } from '../roleGridColumns';
import type { RoleFormState, RoleRecord, ToastState } from '../types';
import { getMutationError } from '../utils';
import { isAdminRoleName } from '../../../shared/api/contracts/roles/roleNames';
import { useRolesOverlayDeepLink } from './useRolesOverlayDeepLink';

type RolesListFilters = {
  searchInput: string;
};

const DEFAULT_ROLES_FILTERS: RolesListFilters = {
  searchInput: '',
};

function sanitizeRolesFilters(raw: unknown): RolesListFilters | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  return {
    searchInput: typeof record.searchInput === 'string' ? record.searchInput : '',
  };
}

export function useRolesPage() {
  const t = useCultureT();
  const rolesQuery = useRolesListQuery();
  const createRoleMutation = useCreateRoleMutation();
  const updateRoleMutation = useUpdateRoleMutation();
  const deleteRoleMutation = useDeleteRoleMutation();

  const roles = rolesQuery.data ?? [];
  const isLoading = rolesQuery.isLoading;
  const isError = rolesQuery.isError;
  const error = isError
    ? formatQueryError(rolesQuery.error, t('roles.list.loadError'))
    : null;

  const retryLoadRoles = useCallback(() => {
    void rolesQuery.refetch();
  }, [rolesQuery]);

  const [filters, setFilters] = usePersistedListFilters({
    listKey: APP_LIST_PREFERENCE_KEYS.roles,
    defaultFilters: DEFAULT_ROLES_FILTERS,
    sanitize: sanitizeRolesFilters,
  });
  const searchInput = filters.searchInput;
  const setSearchInput = useCallback((next: string) => {
    setFilters({ searchInput: next });
  }, [setFilters]);
  const [searchText, setSearchText] = useState(searchInput);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [historyRole, setHistoryRole] = useState<RoleRecord | null>(null);
  const [form, setForm] = useState<RoleFormState>(EMPTY_ROLE_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null);
  const [editForm, setEditForm] = useState<RoleFormState>(EMPTY_ROLE_FORM);
  const [editError, setEditError] = useState<string | null>(null);

  const [attributesRole, setAttributesRole] = useState<RoleRecord | null>(null);
  const [attributeValues, setAttributeValues] = useState<Record<number, unknown>>({});
  const [attributesError, setAttributesError] = useState<string | null>(null);
  const [isSavingAttributes, setIsSavingAttributes] = useState(false);
  const updateRoleAttributesMutation = useUpdateRoleAttributesMutation();

  const [mcpAccessRole, setMcpAccessRole] = useState<RoleRecord | null>(null);
  const [mcpAccessGrants, setMcpAccessGrants] = useState<RoleMcpGrantInput[]>([]);
  const [mcpAccessError, setMcpAccessError] = useState<string | null>(null);
  const replaceRoleMcpGrantsMutation = useReplaceRoleMcpGrantsMutation();

  const [deleteRole, setDeleteRole] = useState<RoleRecord | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchText(searchInput), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (type: ToastState['type'], text: string) => setToast({ type, text });

  const {
    open: openRoleFunctionAccess,
    modalProps: roleFunctionAccessModalProps,
  } = useEntityFunctionAccessModalState('role', {
    onPersisted: () => showToast('success', t('roles.toast.functionAccessSaved')),
  });

  const openCreateModal = () => {
    setShowCreateModal(true);
    setFormError(null);
    setForm(EMPTY_ROLE_FORM);
  };

  const handleCreate = async () => {
    if (!form.name.trim()) {
      setFormError(t('roles.form.nameRequired'));
      return;
    }

    setFormError(null);
    try {
      const { data } = await createRoleMutation.mutateAsync({
        name: form.name.trim(),
        note: form.note.trim() || undefined,
      });
      const mutationError = getMutationError(data, t('roles.form.createFailed'));
      if (mutationError) {
        setFormError(mutationError);
        return;
      }
      setForm(EMPTY_ROLE_FORM);
      setShowCreateModal(false);
      showToast('success', t('roles.toast.created'));
    } catch (caught) {
      setFormError(formatDeleteErrorMessage(caught, t, 'roles.form.createFailed'));
    }
  };

  const startEdit = (role: RoleRecord) => {
    if (isAdminRoleName(role.name)) return;
    setEditingRole(role);
    setEditForm({ name: role.name, note: role.note ?? '' });
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingRole(null);
    setEditForm(EMPTY_ROLE_FORM);
    setEditError(null);
  };

  const saveEdit = async () => {
    if (!editingRole) return;

    setEditError(null);
    try {
      const { data } = await updateRoleMutation.mutateAsync({
        roleId: editingRole.id,
        payload: { note: editForm.note.trim() || null },
      });
      const mutationError = getMutationError(data, t('roles.form.saveFailed'));
      if (mutationError) {
        setEditError(mutationError);
        return;
      }
      cancelEdit();
      showToast('success', t('roles.toast.updated'));
    } catch (caught) {
      setEditError(formatDeleteErrorMessage(caught, t, 'roles.form.saveFailed'));
    }
  };

  const openEditAttributes = (role: RoleRecord) => {
    if (isAdminRoleName(role.name)) return;
    setAttributesRole(role);
    setAttributesError(null);
    setAttributeValues({});
  };

  const cancelAttributesEdit = () => {
    setAttributesRole(null);
    setAttributeValues({});
    setAttributesError(null);
  };

  const saveRoleAttributes = async () => {
    if (!attributesRole || isSavingAttributes) return;

    setAttributesError(null);
    setIsSavingAttributes(true);
    try {
      const roleId = Number(attributesRole.id);
      const attributesData = await fetchRoleAttributes(roleId);
      const { data } = await updateRoleAttributesMutation.mutateAsync({
        roleId,
        payload: buildAttributeValuesPayload(attributesData.items, attributeValues),
      });
      const mutationError = getMutationError(data, t('roles.attributes.saveFailed'));
      if (mutationError) {
        setAttributesError(mutationError);
        return;
      }
      cancelAttributesEdit();
      showToast('success', t('feedback.attributesUpdated'));
    } catch (caught) {
      setAttributesError(formatDeleteErrorMessage(caught, t, 'roles.attributes.saveFailed'));
    } finally {
      setIsSavingAttributes(false);
    }
  };

  const openEditMcpAccess = (role: RoleRecord) => {
    if (isAdminRoleName(role.name)) return;
    setMcpAccessRole(role);
    setMcpAccessError(null);
    setMcpAccessGrants([]);
  };

  const cancelMcpAccessEdit = () => {
    setMcpAccessRole(null);
    setMcpAccessGrants([]);
    setMcpAccessError(null);
  };

  const saveRoleMcpAccess = async () => {
    if (!mcpAccessRole) return;

    setMcpAccessError(null);
    try {
      await replaceRoleMcpGrantsMutation.mutateAsync({
        roleName: mcpAccessRole.name,
        payload: { grants: mcpAccessGrants },
      });
      cancelMcpAccessEdit();
      showToast('success', t('roles.toast.mcpAccessSaved'));
    } catch (caught) {
      setMcpAccessError(formatDeleteErrorMessage(caught, t, 'roles.mcpAccess.saveFailed'));
    }
  };

  const openEditFunctionAccess = useCallback((role: RoleRecord) => {
    if (isAdminRoleName(role.name)) return;
    openRoleFunctionAccess(role.name, role.name);
  }, [openRoleFunctionAccess]);

  const requestDelete = (role: RoleRecord) => {
    setDeleteRole(role);
    setDeleteError(null);
  };

  const cancelDelete = () => {
    setDeleteRole(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deleteRole) return;

    setDeleteError(null);
    try {
      const { data } = await deleteRoleMutation.mutateAsync(deleteRole.id);
      const mutationError = getMutationError(data, t('confirmDelete.failed'));
      if (mutationError) {
        setDeleteError(mutationError);
        return;
      }
      setDeleteRole(null);
      showToast('success', t('roles.toast.deleted'));
    } catch (caught) {
      setDeleteError(formatDeleteErrorMessage(caught, t));
    }
  };

  const searchFilteredRoles = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return roles;

    return roles.filter((role) =>
      role.name.toLowerCase().includes(q)
      || (role.note ?? '').toLowerCase().includes(q)
      || String(role.id).includes(q),
    );
  }, [roles, searchText]);

  const gridColumnHandlers = useMemo(() => ({
    onEdit: startEdit,
    onEditMcpAccess: openEditMcpAccess,
    onEditFunctionAccess: openEditFunctionAccess,
    onEditAttributes: openEditAttributes,
    onDelete: requestDelete,
    onOpenHistory: setHistoryRole,
  }), [startEdit, openEditMcpAccess, openEditFunctionAccess, openEditAttributes, requestDelete]);

  const gridColumns = useMemo(
    () => createRoleGridColumns(gridColumnHandlers, t),
    [gridColumnHandlers, t],
  );

  const getCardRowActions = useCallback(
    (role: RoleRecord) => createRoleGridRowActions(role, gridColumnHandlers, t),
    [gridColumnHandlers, t],
  );

  useRolesOverlayDeepLink({
    enabled: !isLoading,
    roles,
    showCreateModal,
    openCreateModal,
    editingRole,
    attributesRole,
    mcpAccessRole,
    deleteRole,
    historyRole,
    startEdit,
    openEditAttributes,
    openEditMcpAccess,
    setHistoryRole,
  });

  return {
    searchInput,
    setSearchInput,
    gridColumns,
    openCreateModal,
    isLoading,
    isError,
    error,
    retryLoadRoles,
    isRefreshingRoles: rolesQuery.isFetching,
    isRetryingRoles: rolesQuery.isFetching && isError,
    displayRoles: searchFilteredRoles,
    rowCount: searchFilteredRoles.length,
    startEdit,
    openEditMcpAccess,
    openEditAttributes,
    requestDelete,
    showCreateModal,
    setShowCreateModal,
    form,
    setForm,
    formError,
    handleCreate,
    isSaving: createRoleMutation.isPending,
    editingRole,
    editForm,
    setEditForm,
    editError,
    cancelEdit,
    saveEdit,
    isUpdating: updateRoleMutation.isPending,
    attributesRole,
    attributeValues,
    setAttributeValues,
    attributesError,
    cancelAttributesEdit,
    saveRoleAttributes,
    isSavingAttributes,
    mcpAccessRole,
    mcpAccessGrants,
    setMcpAccessGrants,
    mcpAccessError,
    cancelMcpAccessEdit,
    saveRoleMcpAccess,
    isSavingMcpAccess: replaceRoleMcpGrantsMutation.isPending,
    roleFunctionAccessModalProps,
    deleteRole,
    deleteError,
    isDeletingRole: deleteRoleMutation.isPending,
    cancelDelete,
    confirmDelete,
    toast,
    historyRole,
    closeHistory: () => setHistoryRole(null),
    getCardRowActions,
  };
}

export type RolesPageState = ReturnType<typeof useRolesPage>;

