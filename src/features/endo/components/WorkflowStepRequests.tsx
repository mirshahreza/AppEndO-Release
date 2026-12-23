import React, { useState } from 'react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { useAnswerWorkflowStepMutation, useWorkflowStepRequestsQuery } from '../../../shared/api/queries/myGrants';
import { AppButton } from '../../../shared/ui';
import { GrantOperationsList } from './GrantOperationsList';

/**
 * #203 — workflows that wait for the signed-in user to let the assistant do a step in their name.
 * Shows the whole step and all it may use; nothing runs before the user allows it.
 */
export const WorkflowStepRequests: React.FC = () => {
  const t = useCultureT();
  const query = useWorkflowStepRequestsQuery();
  const answer = useAnswerWorkflowStepMutation();
  const [isFailed, setIsFailed] = useState(false);
  const items = query.data ?? [];
  if (items.length === 0 && !query.isError) return null;

  const send = async (id: string, value: 'allow' | 'refuse') => {
    setIsFailed(false);
    try {
      await answer.mutateAsync({ id, answer: value });
    } catch {
      setIsFailed(true);
    }
  };

  return (
    <section className="flex flex-col gap-2" aria-label={t('endo.workflowStep.title')}>
      <h3 className="text-sm font-semibold">{t('endo.workflowStep.title')}</h3>
      {query.isError ? <p className="text-xs text-rose-600" role="alert">{t('endo.workflowStep.loadFailed')}</p> : null}
      {isFailed ? <p className="text-xs text-rose-600" role="alert">{t('endo.workflowStep.answerFailed')}</p> : null}
      {items.map((item) => (
        <div key={item.id} className="rounded border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-xs text-amber-950" data-testid="workflow-step-request">
          <p className="text-amber-800">{t('endo.workflowStep.asks').replace('{workflow}', () => item.workflowName)}</p>
          <p className="mt-0.5 break-words font-semibold" dir="auto">{item.title}</p>
          <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words" dir="auto">{item.instructions}</p>
          <p className="mb-1 mt-1.5 text-amber-800">{t('endo.grants.card.operations')}</p>
          <GrantOperationsList operations={item.operations} />
          <p className="mt-1.5 text-amber-800">{t('endo.workflowStep.until').replace('{days}', String(item.days))}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <AppButton type="button" size="sm" intent="primary" disabled={answer.isPending} onClick={() => { void send(item.id, 'allow'); }}>
              {t('endo.workflowStep.allow')}
            </AppButton>
            <AppButton type="button" size="sm" intent="secondary" disabled={answer.isPending} onClick={() => { void send(item.id, 'refuse'); }}>
              {t('endo.workflowStep.refuse')}
            </AppButton>
          </div>
        </div>
      ))}
    </section>
  );
};
