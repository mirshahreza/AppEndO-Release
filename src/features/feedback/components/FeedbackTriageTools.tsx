import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import {
  AppButton,
  CreateEditModalShell,
  DirectionalText,
  FormField,
  UiTextarea,
} from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import type {
  FeedbackTicketDetailDto,
  FeedbackTriageDto,
  UpdateFeedbackStatusRequest,
} from '../../../shared/api/contracts/feedback/types';
import { allowedFeedbackStatusTargets } from '../../../shared/lib/feedback/feedbackStatusTransitions';
import { feedbackApi } from '../../../shared/feedback/feedbackApi';
import { useFeedbackAccess } from '../hooks/useFeedbackAccess';
import { useFeedbackTextToolsAvailable } from '../hooks/useFeedbackTextToolsAvailable';
import { feedbackPriorityLabel, feedbackStatusLabel } from '../feedbackDisplayLabels';
import type { FeedbackStatusDraft } from './FeedbackStatusActionBar';
import { feedbackErrorMessage } from '../lib/feedbackErrorMessage';
import { triageQuestionsNote, triageQuestionsText } from '../lib/feedbackTriageNote';
import { cn } from '../../../lib/utils';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className={cn('space-y-1.5 border-t pt-3', BORDER_SUBTLE_CLASS)}>
    <h3 className={cn('text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{title}</h3>
    {children}
  </section>
);

const Reason: React.FC<{ text: string }> = ({ text }) => (
  text ? <DirectionalText as="p" text={text} className={cn('text-xs', TEXT_MUTED_CLASS)} /> : null
);

type TriageDialogProps = {
  ticket: FeedbackTicketDetailDto;
  busy: boolean;
  onClose: () => void;
  onChangeStatus: (request: UpdateFeedbackStatusRequest) => Promise<void>;
  onDraftStatus: (draft: FeedbackStatusDraft) => void;
};

const TriageDialog: React.FC<TriageDialogProps> = ({ ticket, busy, onClose, onChangeStatus, onDraftStatus }) => {
  const t = useCultureT();
  const capabilities = useFeedbackAccess(ticket.pageKey);
  const [triage, setTriage] = useState<FeedbackTriageDto | null>(null);
  const [questions, setQuestions] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [priorityError, setPriorityError] = useState<string | null>(null);

  // Suggestions only hand off to the moves this admin may make right now.
  const targets = useMemo(
    () => allowedFeedbackStatusTargets(ticket.status, { capabilities, isSubmitter: false }),
    [capabilities, ticket.status],
  );

  const suggest = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await feedbackApi.suggestTriage(ticket.id);
      setTriage(response.triage);
      setQuestions(triageQuestionsText(response.triage.questions));
    } catch (err) {
      setError(feedbackErrorMessage(err, t, 'feedback.triage.error'));
    } finally {
      setLoading(false);
    }
  }, [t, ticket.id]);

  useEffect(() => {
    void suggest();
  }, [suggest]);

  const applyPriority = async (request: UpdateFeedbackStatusRequest) => {
    setApplying(true);
    setPriorityError(null);
    try {
      await onChangeStatus(request);
      onClose();
    } catch (err) {
      setPriorityError(feedbackErrorMessage(err, t, 'feedback.inbox.statusError'));
      setApplying(false);
    }
  };

  const handOff = (draft: FeedbackStatusDraft) => {
    onDraftStatus(draft);
    onClose();
  };

  const priority = triage?.priority ?? null;
  const priorityChanges = Boolean(priority && priority.priority !== ticket.priority);
  const empty = Boolean(
    triage && !triage.subject && !priorityChanges && triage.duplicates.length === 0 && triage.questions.length === 0,
  );

  return (
    <CreateEditModalShell
      ariaLabel={t('feedback.triage.title')}
      title={(
        <span className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {t('feedback.triage.title')}
        </span>
      )}
      size="lg"
      onClose={applying ? () => undefined : onClose}
      footer={(
        <>
          <AppButton intent="secondary" size="sm" className="me-auto" disabled={loading || applying} onClick={() => void suggest()}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} aria-hidden />
            {t('feedback.triage.again')}
          </AppButton>
          <AppButton intent="cancel" size="sm" onClick={onClose} disabled={applying}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.close')}
          </AppButton>
        </>
      )}
    >
      <div className="space-y-3">
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('feedback.triage.note')}</p>
        {loading ? (
          <p className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('feedback.triage.loading')}
          </p>
        ) : null}
        {error ? <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p> : null}
        {!loading && empty ? <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t('feedback.triage.none')}</p> : null}

        {!loading && triage && triage.duplicates.length > 0 ? (
          <Section title={t('feedback.triage.duplicates')}>
            <ul className="space-y-2">
              {triage.duplicates.map((duplicate) => (
                <li key={duplicate.ticketId} className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <DirectionalText
                      as="p"
                      text={`#${duplicate.ticketId} · ${duplicate.title}`}
                      className={cn('text-sm', TEXT_STRONG_CLASS)}
                    />
                    <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{feedbackStatusLabel(t, duplicate.status)}</p>
                    <Reason text={duplicate.reason} />
                  </div>
                  {targets.includes('DUPLICATE') ? (
                    <AppButton
                      type="button"
                      intent="utility"
                      size="sm"
                      disabled={busy || applying}
                      onClick={() => handOff({
                        status: 'DUPLICATE',
                        duplicateOfId: duplicate.ticketId,
                        note: t('feedback.triage.duplicateNote').replace('{id}', duplicate.ticketId),
                      })}
                    >
                      {t('feedback.triage.markDuplicate')}
                    </AppButton>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('feedback.triage.mergeHint')}</p>
          </Section>
        ) : null}

        {!loading && triage?.subject ? (
          <Section title={t('feedback.triage.subject')}>
            <DirectionalText as="p" text={triage.subject.label} className={cn('text-sm', TEXT_STRONG_CLASS)} />
            <Reason text={triage.subject.reason} />
          </Section>
        ) : null}

        {!loading && priority && priorityChanges ? (
          <Section title={t('feedback.triage.priority')}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className={cn('text-sm', TEXT_STRONG_CLASS)}>
                  {t('feedback.triage.priorityChange')
                    .replace('{from}', feedbackPriorityLabel(t, ticket.priority))
                    .replace('{to}', feedbackPriorityLabel(t, priority.priority))}
                </p>
                <Reason text={priority.reason} />
              </div>
              {capabilities.canTriage ? (
                <AppButton
                  type="button"
                  intent="utility"
                  size="sm"
                  disabled={busy || applying}
                  onClick={() => void applyPriority({ status: ticket.status, priority: priority.priority })}
                >
                  {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                  {t('feedback.triage.usePriority')}
                </AppButton>
              ) : null}
            </div>
            {priorityError ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{priorityError}</bdi></p> : null}
          </Section>
        ) : null}

        {!loading && triage && triage.questions.length > 0 ? (
          <Section title={t('feedback.triage.questions')}>
            <FormField label={t('feedback.triage.questionsLabel')}>
              <UiTextarea
                size="sm"
                rows={4}
                aiAssist={false}
                value={questions}
                onChange={(event) => setQuestions(event.target.value)}
                ariaLabel={t('feedback.triage.questionsLabel')}
              />
            </FormField>
            {targets.includes('NEEDS_INFO') ? (
              <div className="flex justify-end">
                <AppButton
                  type="button"
                  intent="warning"
                  size="sm"
                  disabled={busy || applying || !triageQuestionsNote(questions)}
                  onClick={() => handOff({ status: 'NEEDS_INFO', note: triageQuestionsNote(questions) })}
                >
                  {t('feedback.triage.askSubmitter')}
                </AppButton>
              </div>
            ) : null}
          </Section>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};

type FeedbackTriageToolsProps = {
  ticket: FeedbackTicketDetailDto;
  disabled?: boolean;
  /** Rejects when the change is refused, so the dialog can show why and stay open. */
  onChangeStatus: (request: UpdateFeedbackStatusRequest) => Promise<void>;
  /** Opens the status form pre-filled; the admin still confirms the move there. */
  onDraftStatus: (draft: FeedbackStatusDraft) => void;
};

/**
 * AI triage suggestions (#443): likely duplicates, a Subject and priority, and questions for
 * NEEDS_INFO. Only suggestions: nothing is saved, and every move goes through the normal status
 * form or priority change. Hidden when no AI model is configured.
 */
export const FeedbackTriageTools: React.FC<FeedbackTriageToolsProps> = ({
  ticket,
  disabled = false,
  onChangeStatus,
  onDraftStatus,
}) => {
  const t = useCultureT();
  const available = useFeedbackTextToolsAvailable(ticket.pageKey);
  const [open, setOpen] = useState(false);

  if (!available) return null;

  return (
    <>
      <AppButton type="button" intent="utility" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        <Sparkles className="h-3.5 w-3.5" aria-hidden />
        {t('feedback.triage.open')}
      </AppButton>
      {open ? (
        <TriageDialog
          key={ticket.id}
          ticket={ticket}
          busy={disabled}
          onClose={() => setOpen(false)}
          onChangeStatus={onChangeStatus}
          onDraftStatus={onDraftStatus}
        />
      ) : null}
    </>
  );
};
