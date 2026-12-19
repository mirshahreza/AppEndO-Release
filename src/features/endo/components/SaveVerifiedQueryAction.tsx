import React, { useMemo, useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { useSaveVerifiedQueryMutation } from '../../../shared/api/queries/verifiedQueries';
import { AppButton } from '../../../shared/ui/AppButton';
import { verifiedAnswerFromToolSteps, type VerifiedQueryToolStep } from '../lib/verifiedQueryFromTurn';

type SaveState = { kind: 'idle' } | { kind: 'saved' } | { kind: 'error'; message: string };

/**
 * #31 decision 16 — under an assistant answer to a data question: saves the user's question with
 * the turn's last successful run_operation or query_readonly as a verified query. Shown only to
 * admins and developers (the caller decides) and only when the turn has such a call.
 */
export const SaveVerifiedQueryAction: React.FC<{
  question: string;
  culture?: string;
  toolSteps?: readonly VerifiedQueryToolStep[];
  disabled?: boolean;
}> = ({ question, culture, toolSteps, disabled = false }) => {
  const t = useCultureT();
  const save = useSaveVerifiedQueryMutation();
  const [state, setState] = useState<SaveState>({ kind: 'idle' });
  const answer = useMemo(() => verifiedAnswerFromToolSteps(toolSteps), [toolSteps]);
  const questionText = question.trim();

  if (!answer || !questionText) return null;

  if (state.kind === 'saved') {
    return (
      <p className="mt-2 flex items-center gap-1 text-[11px] text-emerald-700" role="status">
        <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
        {t('endo.verifiedQuery.saved')}
      </p>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="endo-save-verified-query">
      <AppButton
        type="button"
        size="sm"
        intent="secondary"
        disabled={disabled || save.isPending}
        title={t('endo.verifiedQuery.hint')}
        onClick={() => {
          save.mutate(
            { questionText: questionText.slice(0, 2000), ...(culture ? { culture } : {}), ...answer },
            {
              onSuccess: () => setState({ kind: 'saved' }),
              onError: (error) => setState({ kind: 'error', message: error instanceof Error ? error.message : String(error) }),
            },
          );
        }}
      >
        <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
        {save.isPending ? t('endo.verifiedQuery.saving') : t('endo.verifiedQuery.save')}
      </AppButton>
      {state.kind === 'error' ? (
        <span className="text-[11px] text-rose-600" role="alert">
          {t('endo.verifiedQuery.failed')} {state.message}
        </span>
      ) : null}
    </div>
  );
};
