import React, { useEffect, useMemo, useState } from 'react';
import { useDisplayDate } from '../../../core/culture/displayDate';
import type {
  FeedbackStatus,
  FeedbackTicketDto,
  UpdateFeedbackStatusRequest,
} from '../../../shared/api/contracts/feedback/types';
import {
  allowedFeedbackStatusTargets,
  feedbackStatusNeedsReason,
} from '../../../shared/lib/feedback/feedbackStatusTransitions';
import { AppButton, FormField, UiInput, UiTextarea } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { useFeedbackAccess } from '../hooks/useFeedbackAccess';
import { feedbackStatusActionLabel, feedbackStatusLabel } from '../feedbackDisplayLabels';

type ButtonIntent = React.ComponentProps<typeof AppButton>['intent'];

const STATUS_INTENT: Partial<Record<FeedbackStatus, ButtonIntent>> = {
  APPROVED: 'confirm',
  SHIPPED: 'primary',
  ACCEPTED: 'confirm',
  REWORK: 'warning',
  NEEDS_INFO: 'warning',
  REJECTED: 'destructive-soft',
};

/**
 * A status move prepared elsewhere (the AI triage suggestions, #443): it opens the same form,
 * filled in, and the admin still edits and confirms it. A new object opens it again.
 */
export type FeedbackStatusDraft = {
  status: FeedbackStatus;
  note: string;
  duplicateOfId?: string;
};

type FeedbackStatusActionBarProps = {
  ticket: FeedbackTicketDto;
  busy: boolean;
  /** The signed-in user submitted this ticket (may accept or ask for rework after SHIPPED). */
  viewerIsSubmitter: boolean;
  onChangeStatus: (request: UpdateFeedbackStatusRequest) => Promise<void>;
  /** Opens the reason form pre-filled, when the move is one this viewer may make. */
  draft?: FeedbackStatusDraft | null;
};

/**
 * One row of status buttons (#438): only the moves this viewer may make from the current
 * status. Moves that need a reason open a short form first; DUPLICATE also asks for the
 * original ticket and DEFERRED for an optional review date.
 */
export const FeedbackStatusActionBar: React.FC<FeedbackStatusActionBarProps> = ({
  ticket,
  busy,
  viewerIsSubmitter,
  onChangeStatus,
  draft = null,
}) => {
  const t = useCultureT();
  const displayDate = useDisplayDate();
  const capabilities = useFeedbackAccess(ticket.pageKey);
  const [pending, setPending] = useState<FeedbackStatus | null>(null);
  const [note, setNote] = useState('');
  const [duplicateOfId, setDuplicateOfId] = useState('');
  const [deferredUntil, setDeferredUntil] = useState('');

  const targets = useMemo(
    () => allowedFeedbackStatusTargets(ticket.status, { capabilities, isSubmitter: viewerIsSubmitter }),
    [capabilities, ticket.status, viewerIsSubmitter],
  );

  useEffect(() => {
    if (!draft || !targets.includes(draft.status)) return;
    setPending(draft.status);
    setNote(draft.note);
    setDuplicateOfId(draft.duplicateOfId ?? '');
    setDeferredUntil('');
    // Only a new draft opens the form; a re-render with the same draft must not reset edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const resetForm = () => {
    setPending(null);
    setNote('');
    setDuplicateOfId('');
    setDeferredUntil('');
  };

  const start = (status: FeedbackStatus) => {
    if (feedbackStatusNeedsReason(status)) {
      resetForm();
      setPending(status);
      return;
    }
    void onChangeStatus({ status });
  };

  const submitPending = async () => {
    if (!pending || !note.trim()) return;
    await onChangeStatus({
      status: pending,
      note: note.trim(),
      ...(pending === 'DUPLICATE' ? { duplicateOfId: duplicateOfId.trim() } : {}),
      ...(pending === 'DEFERRED' && deferredUntil ? { deferredUntil } : {}),
    });
    resetForm();
  };

  const yourTurn = viewerIsSubmitter && ticket.status === 'NEEDS_INFO';
  const canSubmitPending = Boolean(
    pending
    && note.trim()
    && (pending !== 'DUPLICATE' || /^\d+$/.test(duplicateOfId.trim())),
  );

  return (
    <div className="space-y-2 border-t border-slate-100 pt-2">
      <p className="text-xs text-slate-500">
        {t('feedback.lifecycle.current').replace('{status}', feedbackStatusLabel(t, ticket.status))}
        {ticket.voteCount > 0
          ? ` · ${t('feedback.lifecycle.votes').replace('{count}', String(ticket.voteCount))}`
          : ''}
        {ticket.duplicateOfId
          ? ` · ${t('feedback.lifecycle.duplicateOf').replace('{id}', ticket.duplicateOfId)}`
          : ''}
        {ticket.deferredUntil
          ? ` · ${t('feedback.lifecycle.reviewOn').replace('{date}', displayDate.date(ticket.deferredUntil))}`
          : ''}
      </p>
      {yourTurn ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-900">
          {t('feedback.lifecycle.yourTurn')}
        </p>
      ) : null}
      {targets.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {targets.map((status) => (
            <AppButton
              key={status}
              type="button"
              size="sm"
              intent={STATUS_INTENT[status] ?? 'utility'}
              disabled={busy}
              onClick={() => start(status)}
            >
              {feedbackStatusActionLabel(t, status)}
            </AppButton>
          ))}
        </div>
      ) : null}
      {pending ? (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/80 p-2">
          {pending === 'DUPLICATE' ? (
            <FormField label={t('feedback.lifecycle.originalTicket')}>
              <UiInput
                size="sm"
                aiAssist={false}
                inputMode="numeric"
                value={duplicateOfId}
                onChange={(event) => setDuplicateOfId(event.target.value)}
                aria-label={t('feedback.lifecycle.originalTicket')}
              />
            </FormField>
          ) : null}
          {pending === 'DEFERRED' ? (
            <FormField label={t('feedback.lifecycle.reviewDate')}>
              <UiInput
                size="sm"
                aiAssist={false}
                type="date"
                value={deferredUntil}
                onChange={(event) => setDeferredUntil(event.target.value)}
                aria-label={t('feedback.lifecycle.reviewDate')}
              />
            </FormField>
          ) : null}
          <UiTextarea
            size="sm"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            ariaLabel={t(pending === 'NEEDS_INFO' ? 'feedback.lifecycle.questionLabel' : 'feedback.lifecycle.reasonLabel')}
            placeholder={t(pending === 'NEEDS_INFO' ? 'feedback.lifecycle.questionLabel' : 'feedback.lifecycle.reasonLabel')}
          />
          <p className="text-[11px] text-slate-500">{t('feedback.lifecycle.reasonVisible')}</p>
          <div className="flex justify-end gap-1">
            <AppButton type="button" intent="cancel" size="sm" onClick={resetForm}>
              {t('actions.cancel')}
            </AppButton>
            <AppButton
              type="button"
              intent={STATUS_INTENT[pending] ?? 'primary'}
              size="sm"
              disabled={!canSubmitPending || busy}
              onClick={() => void submitPending()}
            >
              {feedbackStatusActionLabel(t, pending)}
            </AppButton>
          </div>
        </div>
      ) : null}
    </div>
  );
};
