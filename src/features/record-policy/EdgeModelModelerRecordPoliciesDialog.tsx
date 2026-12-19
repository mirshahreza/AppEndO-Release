import React, { useEffect, useMemo, useState } from 'react';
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
import { CreateEditModalShell } from '../../shared/ui';
import { MODELER_CAPTION_CLASS } from '../../shared/data-studio/modelerChipStyles';
import { RecordPolicyNameDialog } from './components/RecordPolicyNameDialog';
import { RecordPolicyPolicyBand } from './components/RecordPolicyPolicyBand';
import { RecordPolicyTreeEditor } from './components/RecordPolicyTreeEditor';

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
      const message = error instanceof Error ? error.message : 'Failed to save filter.';
      setFormError(message);
      throw error;
    }
  };

  const createFilter = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameDialogError('Filter name is required.');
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
      const message = error instanceof Error ? error.message : 'Failed to save filter.';
      setNameDialogError(message);
      setFormError(message);
    }
  };

  const deleteActiveFilter = async () => {
    if (!activePolicyId) {
      return;
    }
    setFormError(null);
    const deletingId = activePolicyId;
    const remaining = policies.filter((policy) => policy.id !== deletingId);
    try {
      await deletePolicyMutation.mutateAsync({ id: deletingId, edgeModelId: model.id });
      setActivePolicyId(remaining[0]?.id ?? null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to delete filter.';
      setFormError(message);
    }
  };

  if (!open) {
    return null;
  }

  return (
    <>
      <CreateEditModalShell
        size="maximized"
        title={(
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span>Record scope filters</span>
            <span className="font-normal text-slate-400" aria-hidden>—</span>
            <span className="truncate font-mono font-semibold text-indigo-600">{model.objectName}</span>
          </span>
        )}
        subtitle="Named filter library for this model. Attach filters per Data API operation — nothing applies automatically."
        secondaryMetaBand={(
          <RecordPolicyPolicyBand
            policyIds={policyIds}
            policies={policies}
            activePolicyId={activePolicyId}
            onSelectPolicy={setActivePolicyId}
            onActivatePolicy={() => {}}
            onAddPolicy={() => {
              setNameDialogError(null);
              setNameDialogOpen(true);
            }}
            onDeleteActivePolicy={() => {
              void deleteActiveFilter();
            }}
          />
        )}
        secondaryMetaBandTone="muted"
        secondaryMetaBandClassName="!overflow-visible !text-inherit !border-slate-200 !bg-slate-100/90 !py-2"
        shellClassName="flex min-h-0 flex-col overflow-hidden"
        bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0 !p-0"
        onClose={onClose}
        onBackdropClick={onClose}
      >
        <div className="flex h-full min-h-0 flex-col">
          {formError ? (
            <p className="shrink-0 border-b border-rose-100 bg-rose-50 px-4 py-2 text-xs font-semibold text-red-600">
              {formError}
            </p>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
            {policiesQuery.isLoading ? (
              <p className={cn('px-4 py-3', MODELER_CAPTION_CLASS)}>Loading filters…</p>
            ) : (
              <RecordPolicyTreeEditor
                activePolicy={activePolicy}
                fields={columns.length > 0 ? columns : ['id']}
                dimensionKeys={dimensionKeys}
                contextKeys={serverContextKeys}
                onSavePolicy={savePolicy}
                onRequestCreatePolicy={() => {
                  setNameDialogError(null);
                  setNameDialogOpen(true);
                }}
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