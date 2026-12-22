import React, { useState } from 'react';
import { CloudOff } from 'lucide-react';
import { workflowsApi } from '../api/workflowsApi';
import type { WorkflowDesignerProjection } from '../types';
import { ConfirmDialogShell, DestructiveConfirmBody, UiSwitch } from '../../../shared/ui';
import { WorkflowPublishDialog } from './ValidationPublishPanel';
import { isWorkflowPublished } from '../lib/workflowPublished';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';

export const WorkflowPublishedSwitch: React.FC<{
  definitionId: number;
  projection: WorkflowDesignerProjection;
  disabled?: boolean;
  onChanged: () => void;
}> = ({ definitionId, projection, disabled = false, onChanged }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const published = isWorkflowPublished(projection);
  const [publishOpen, setPublishOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [incompleteInstanceCount, setIncompleteInstanceCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestPublish = () => {
    setError(null);
    setPublishOpen(true);
  };

  const requestUnpublish = async () => {
    setError(null);
    setBusy(true);
    try {
      const result = await workflowsApi.getUnpublishImpact(definitionId);
      setIncompleteInstanceCount(result.impact.incompleteInstanceCount);
      setUnpublishOpen(true);
    } catch (unpublishError) {
      // Without the impact the dialog opens with the error and stays blocked.
      setIncompleteInstanceCount(null);
      setUnpublishOpen(true);
      setError(formatDeleteErrorMessage(unpublishError, t, 'workflows.confirm.unpublish.impactFailed'));
    } finally {
      setBusy(false);
    }
  };

  const confirmUnpublish = async () => {
    setBusy(true);
    setError(null);
    try {
      await workflowsApi.unpublish(definitionId, projection.definition.stateVersion);
      setUnpublishOpen(false);
      onChanged();
    } catch (unpublishError) {
      setError(formatDeleteErrorMessage(unpublishError, t, 'workflows.confirm.unpublish.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex shrink-0 translate-y-px items-center gap-2 border-s border-slate-200 ps-2">
        <UiSwitch
          aria-label={t('workflows.editor.published')}
          isSelected={published}
          isDisabled={disabled || busy}
          onChange={(nextSelected) => {
            if (nextSelected) {
              requestPublish();
              return;
            }
            void requestUnpublish();
          }}
          label={t('workflows.editor.published')}
        />
      </div>

      <WorkflowPublishDialog
        open={publishOpen}
        definitionId={definitionId}
        projection={projection}
        onClose={() => setPublishOpen(false)}
        onPublished={() => {
          setPublishOpen(false);
          onChanged();
        }}
      />

      <ConfirmDialogShell
        open={unpublishOpen}
        size="md"
        title={t('workflows.confirm.unpublish.title')}
        icon={<CloudOff className="h-4 w-4" />}
        onClose={() => setUnpublishOpen(false)}
        onConfirm={() => { void confirmUnpublish(); }}
        confirmLabel={t('workflows.confirm.unpublish.title')}
        confirmIcon={<CloudOff className="h-3.5 w-3.5" />}
        confirmDisabled={incompleteInstanceCount === null}
        isConfirming={busy}
        confirmingLabel={t('workflows.confirm.unpublish.busy')}
        cancelLabel={t('actions.close')}
        error={error}
      >
        <DestructiveConfirmBody
          question={t('workflows.confirm.unpublish.question')}
          warning={t('workflows.confirm.unpublish.warning')}
          entityName={projection.definition.key}
          extra={incompleteInstanceCount === null ? undefined : incompleteInstanceCount > 0 ? (
            <p className="text-start text-xs font-semibold text-rose-700">
              {interpolateOperationsTemplate(
                t('workflows.confirm.unpublish.running'),
                { count: incompleteInstanceCount.toLocaleString(locale) },
              )}
            </p>
          ) : (
            <p className="text-start text-xs text-slate-600">{t('workflows.confirm.unpublish.noneRunning')}</p>
          )}
        />
      </ConfirmDialogShell>
    </>
  );
};
