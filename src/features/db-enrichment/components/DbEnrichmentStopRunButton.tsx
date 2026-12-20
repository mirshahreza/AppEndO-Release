import React from 'react';
import { CircleStop } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { AppButton, showAppFeedbackToast } from '../../../shared/ui';
import { formatDbEnrichmentError, useStopDbEnrichmentRunMutation } from '../../../shared/api/queries/dbEnrichment';

type DbEnrichmentStopRunButtonProps = {
  dataSourceId: string;
  runId: number;
  className?: string;
};

/** #112 — stops a queued or running run; it halts at its next table or step and keeps what it wrote. */
export const DbEnrichmentStopRunButton: React.FC<DbEnrichmentStopRunButtonProps> = ({ dataSourceId, runId, className }) => {
  const t = useCultureT();
  const stopMutation = useStopDbEnrichmentRunMutation(dataSourceId);
  const handleStop = () => {
    stopMutation.mutate(runId, {
      onSuccess: (status) => showAppFeedbackToast(
        t(status === 'cancelled' ? 'dbEnrichment.stop.stopped' : 'dbEnrichment.stop.stopping'),
        { type: 'success' },
      ),
      onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
    });
  };
  return (
    <AppButton
      className={className}
      intent="destructive-soft"
      size="sm"
      disabled={stopMutation.isPending || stopMutation.isSuccess}
      onClick={handleStop}
      data-testid="db-enrichment-stop-run"
    >
      <CircleStop className="h-3.5 w-3.5" />
      {t('dbEnrichment.stop.action')}
    </AppButton>
  );
};
