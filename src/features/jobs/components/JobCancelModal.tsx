import React from 'react';
import { Ban } from 'lucide-react';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';
import type { JobGridRow } from '../../../shared/api/contracts/jobs/types';
import { useCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';

type JobCancelModalProps = {
  job: JobGridRow | null;
  cancelError: string | null;
  isCancelling?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const JobCancelModal: React.FC<JobCancelModalProps> = ({
  job,
  cancelError,
  isCancelling = false,
  onCancel,
  onConfirm,
}) => {
  const t = useCultureT();

  if (!job) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t(operationsKey('jobs.cancel.title'))}
      icon={<Ban className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      cancelLabel={t(operationsKey('jobs.cancel.keep'))}
      confirmLabel={t(operationsKey('jobs.cancel.confirm'))}
      confirmIcon={<Ban className="h-3.5 w-3.5" />}
      confirmingLabel={t(operationsKey('jobs.cancel.busy'))}
      isConfirming={isCancelling}
      error={cancelError}
    >
      <DestructiveConfirmBody
        question={t(operationsKey('jobs.cancel.message'))}
        warning={job.status === 'running' ? t(operationsKey('jobs.cancel.runningNote')) : null}
        entityName={job.title}
        entityDetail={`#${job.id}`}
      />
    </ConfirmDialogShell>
  );
};
