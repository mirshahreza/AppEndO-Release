import React, { useEffect, useMemo, useState } from 'react';
import { Shield, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { EdgeModelDefinition } from '../../shared/api/contracts/data-api';
import {
  isAllowedRecordPolicyContextRef,
  PRESET_SCOPE_CONTEXT_KEYS,
  type RecordPolicyDocument,
} from '../../shared/api/contracts/record-policy';
import {
  useDeleteRecordPolicyMutation,
  useRecordPoliciesQuery,
  useSaveRecordPolicyMutation,
  useScopeDimensionsQuery,
} from '../../shared/api/queries/record-policy';
import { useSessionContextSettingsQuery } from '../../shared/api/queries/sessionContextSettings';
import {
  AppButton,
  CreateEditModalShell,
  DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS,
  QueryErrorPanel,
} from '../../shared/ui';
import { BORDER_DEFAULT_CLASS } from '../../shared/ui/neutralTones';
import { MODELER_CAPTION_CLASS } from '../../shared/data-studio/modelerChipStyles';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { formatPolicyError } from './lib/formatPolicyError';
import { RecordPolicyNameDialog } from './components/RecordPolicyNameDialog';
import { RecordPolicyPolicyBand } from './components/RecordPolicyPolicyBand';
import { RecordPolicyTreeEditor } from './components/RecordPolicyTreeEditor';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../shared/ui/surfaceClasses';

type EdgeModelModelerRecordPoliciesDialogProps = {
  open: boolean;
  onClose: () => void;
  model: EdgeModelDefinition;
};

const newFilterId = (): string => `rp_${Date.now().toString(36)}`;

export const EdgeModelModelerRecordPoliciesDialog: React.FC<EdgeModelModelerRecordPoliciesDialogProps> = ({
  open,
  onClose,
  model,
}) => {
  const policiesQuery = useRecordPoliciesQuery(model.id, open);
  const dimensionsQuery = useScopeDimensionsQuery();
  const sessionContextQuery = useSessionContextSettingsQuery();
  const savePolicyMutation = useSaveRecordPolicyMutation();
  const deletePolicyMutation = useDeleteRecordPolicyMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const [activePolicyId, setActivePolicyId] = useState<string | null>(null);
  const t = useOptionalCultureT();
  const [nameDialogOpen, setNameDialogOpen] = useState(false);
  const [nameDialogError, setNameDialogError] = useState<string | null>(null);

  const policies = policiesQuery.data ?? [];
  const policyIds = useMemo(() => policies.map((policy) => policy.id), [policies]);
  const activePolicy = policies.find((policy) => policy.id === activePolicyId) ?? null;
  const columns = model.columns.map((column) => column.field);
  const fallbackField = columns[0] ?? 'id';
  const dimensionKeys = useMemo(
    () => (dimensionsQuery.data ?? []).map((dimension) => dimension.key),
    [dimensionsQuery.data],
  );

  useEffect(() => {
    if (!open) {
      setFormError(null);
      setActivePolicyId(null);
      setNameDialogOpen(false);
      setNameDialogError(null);
      return;
    }
    if (policyIds.length === 0) {
      setActivePolicyId(null);
      return;
    }
    if (activePolicyId && policyIds.includes(activePolicyId)) {
      return;
    }
    setActivePolicyId(policyIds[0] ?? null);
  }, [activePolicyId, open, policyIds]);

  const serverContextKeys = useMemo(() => {
    const fromSettings = (sessionContextQuery.data ?? [])
      .flatMap((group) => group.entries)
      .filter((entry) => entry.server)
      .map((entry) => entry.contextKey);
    const presets = Object.values(PRESET_SCOPE_CONTEXT_KEYS);
    return [...new Set(['user.id', 'sys.roles', ...presets, ...fromSettings])]
      .filter((key) => isAllowedRecordPolicyContextRef(key))
      .sort();
  }, [sessionContextQuery.data]);

  const savePolicy = async (document: RecordPolicyDocument) => {
    setFormError(null);
    try {
      await savePolicyMutation.mutateAsync(document);
    } catch (error) {
      setFormError(formatPolicyError(error, t, 'recordPolicy.saveFailed'));
    }
  };

  const createFilter = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameDialogError(t('recordPolicy.create.nameRequired'));
      return;
    }
    setFormError(null);
    setNameDialogError(null);
    const document: RecordPolicyDocument = {
      id: newFilterId(),
      edgeModelId: model.id,
      name: trimmed,
      predicate: { op: 'isNotNull', field: fallbackField },
      enabled: true,
      version: 1,
    };
    try {
      await savePolicyMutation.mutateAsync(document);
      setActivePolicyId(document.id);
      setNameDialogOpen(false);
    } catch (error) {
      setNameDialogError(formatPolicyError(error, t, 'recordPolicy.create.failed'));
    }
  };

  const deleteActiveFilter = async () => {
    if (!activePolicyId || deletePolicyMutation.isPending) {
      return;
    }
    setFormError(null);
    const deletingId = activePolicyId;
    const remaining = policies.filter((policy) => policy.id !== deletingId);
    try {
      await deletePolicyMutation.mutateAsync({ id: deletingId, edgeModelId: model.id });
      setActivePolicyId(remaining[0]?.id ?? null);
    } catch (error) {
      setFormError(formatPolicyError(error, t, 'recordPolicy.deleteFailed'));
    }
  };

  if (!open) {
    return null;
  }

  const title = t('recordPolicy.title');
  const openNameDialog = () => {
    setNameDialogError(null);
    setNameDialogOpen(true);
  };

  return (
    <>
      <CreateEditModalShell
        size="maximized"
        ariaLabel={title}
        title={(
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 sm:flex-nowrap">
            <span className="flex min-w-0 max-w-full items-center gap-2">
              <Shield className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
              <span className="min-w-0 truncate">{title}</span>
            </span>
            <span className={`${DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS} hidden shrink-0 sm:block`} aria-hidden="true" />
            <bdi dir="ltr" title={model.objectName} className="min-w-0 max-w-full truncate font-mono font-semibold text-indigo-600">
              {model.objectName}
            </bdi>
          </span>
        )}
        subtitle={t('recordPolicy.subtitle')}
        closeOnEscape={!nameDialogOpen}
        footer={(
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.close')}
          </AppButton>
        )}
        secondaryMetaBand={(
          <RecordPolicyPolicyBand
            policyIds={policyIds}
            policies={policies}
            activePolicyId={activePolicyId}
            isLoaded={policiesQuery.isSuccess}
            isDeleting={deletePolicyMutation.isPending}
            onSelectPolicy={setActivePolicyId}
            onActivatePolicy={() => {}}
            onAddPolicy={openNameDialog}
            onDeleteActivePolicy={() => {
              void deleteActiveFilter();
            }}
          />
        )}
        secondaryMetaBandTone="muted"
        secondaryMetaBandClassName="!overflow-visible !text-inherit !py-2"
        shellClassName={`flex min-h-0 flex-col overflow-hidden ${CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}`}
        bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0 !p-0"
        onClose={onClose}
        onBackdropClick={onClose}
      >
        <div className="flex h-full min-h-0 flex-col">
          {formError ? (
            <p role="alert" className={cn('shrink-0 border-b px-4 py-2 text-xs text-rose-700', BORDER_DEFAULT_CLASS)}>
              {formError}
            </p>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {policiesQuery.isLoading ? (
              <p role="status" className={cn('px-4 py-3', MODELER_CAPTION_CLASS)}>{t('recordPolicy.loading')}</p>
            ) : policiesQuery.isError ? (
              <div className="p-4">
                <QueryErrorPanel
                  message={formatPolicyError(policiesQuery.error, t, 'recordPolicy.loadFailed')}
                  onRetry={() => { void policiesQuery.refetch(); }}
                  isRetrying={policiesQuery.isFetching}
                />
              </div>
            ) : (
              <RecordPolicyTreeEditor
                activePolicy={activePolicy}
                fields={columns.length > 0 ? columns : ['id']}
                dimensionKeys={dimensionKeys}
                contextKeys={serverContextKeys}
                onSavePolicy={savePolicy}
                onRequestCreatePolicy={openNameDialog}
              />
            )}
          </div>
        </div>
      </CreateEditModalShell>
      <RecordPolicyNameDialog
        open={nameDialogOpen}
        isSaving={savePolicyMutation.isPending}
        error={nameDialogError}
        onClose={() => {
          if (savePolicyMutation.isPending) {
            return;
          }
          setNameDialogOpen(false);
          setNameDialogError(null);
        }}
        onSubmit={(name) => {
          void createFilter(name);
        }}
      />
    </>
  );
};