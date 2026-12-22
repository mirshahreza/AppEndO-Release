import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  ConfirmDialogShell,
  DestructiveConfirmBody,
  UiInput,
} from '../../../shared/ui';
import type { WorkflowDeletePreview } from '../lib/workflowDeletePreview';
import type { WorkflowDefinitionSummary } from '../types';

type WorkflowDeleteTarget = WorkflowDefinitionSummary;

type WorkflowDeleteModalProps = {
  target: WorkflowDeleteTarget | null;
  preview: WorkflowDeletePreview | null;
  confirmName: string;
  error: string | null;
  isDeleting: boolean;
  isLoadingPreview: boolean;
  onConfirmNameChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

const ExecutionHistoryDetails: React.FC<{ preview: WorkflowDeletePreview }> = ({ preview }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const countText = (key: string, count: number) => interpolateOperationsTemplate(
    t(`confirmDelete.workflow.${key}`),
    { count: count.toLocaleString(locale) },
  );

  return (
    <div className="flex flex-col gap-2 text-start text-xs text-slate-600">
      <p>{t('confirmDelete.workflow.history')}</p>
      <ul className="flex list-disc flex-col gap-0.5 ps-5 text-slate-700">
        <li>{countText('runs', preview.instanceCount)}</li>
        {preview.revisionCount > 0 ? <li>{countText('revisions', preview.revisionCount)}</li> : null}
        {preview.nonTerminalInstanceCount > 0 ? (
          <li className="font-semibold text-rose-700">{countText('running', preview.nonTerminalInstanceCount)}</li>
        ) : null}
      </ul>
    </div>
  );
};

export const WorkflowDeleteModal: React.FC<WorkflowDeleteModalProps> = ({
  target,
  preview,
  confirmName,
  error,
  isDeleting,
  isLoadingPreview,
  onConfirmNameChange,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();

  if (!target) {
    return null;
  }

  const canDelete = Boolean(preview?.canDelete);
  const requiresTypedConfirmation = canDelete && Boolean(preview?.hasExecutionHistory);
  const canConfirmDelete = canDelete
    && !isLoadingPreview
    && (!requiresTypedConfirmation || confirmName.trim() === target.key);
  const subflowReferencers = preview?.subflowReferencers ?? [];
  const typeNameLabel = t('confirmDelete.workflow.typeName');

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.workflow.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.workflow.title')}
      confirmDisabled={!canConfirmDelete}
      isConfirming={isDeleting}
      confirmingLabel={t('actions.deleting')}
      error={error}
    >
      <div className="flex flex-col gap-4">
        <DestructiveConfirmBody
          question={t('confirmDelete.workflow.question')}
          warning={canDelete ? undefined : null}
          entityName={target.key}
          entityDetail={target.scopeKey !== 'global'
            ? (
              <span className="font-sans">
                {interpolateOperationsTemplate(t('confirmDelete.workflow.scope'), { scope: target.scopeKey })}
              </span>
            )
            : undefined}
          extra={isLoadingPreview ? (
            <p className="text-start text-xs text-slate-500">{t('confirmDelete.workflow.loading')}</p>
          ) : canDelete && preview ? (
            preview.hasExecutionHistory
              ? <ExecutionHistoryDetails preview={preview} />
              : <p className="text-start text-xs text-slate-600">{t('confirmDelete.workflow.draftOnly')}</p>
          ) : null}
        />

        {!isLoadingPreview && preview && !canDelete ? (
          <div className="text-start text-xs text-amber-800">
            <p className="font-semibold">
              {t(subflowReferencers.length > 0
                ? 'confirmDelete.workflow.blockedReferenced'
                : 'confirmDelete.workflow.blockedPublished')}
            </p>
            {subflowReferencers.length > 0 ? (
              <ul className="mt-1 list-disc ps-5">
                {subflowReferencers.map((referencer) => (
                  <li key={referencer.id} className="font-mono"><bdi>{referencer.key}</bdi></li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {!isLoadingPreview && requiresTypedConfirmation ? (
          <div className="space-y-[2px]">
            <label className="block ps-[4px] text-xs font-semibold text-slate-600">{typeNameLabel}</label>
            <UiInput
              size="sm"
              aiAssist={false}
              autoDir={false}
              dir="ltr"
              value={confirmName}
              onChange={(event) => onConfirmNameChange(event.target.value)}
              placeholder={target.key}
              ariaLabel={typeNameLabel}
              className="font-mono"
              disabled={isDeleting}
            />
            <p className="ps-[4px] text-xs text-slate-600">{t('confirmDelete.nameMustMatch')}</p>
          </div>
        ) : null}
      </div>
    </ConfirmDialogShell>
  );
};
