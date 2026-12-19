import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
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
import { feedbackApi, FeedbackApiError } from '../../../shared/feedback/feedbackApi';
import { useFeedbackAccess } from '../hooks/useFeedbackAccess';
import { useFeedbackTextToolsAvailable } from '../hooks/useFeedbackTextToolsAvailable';
import { feedbackPriorityLabel, feedbackStatusLabel } from '../feedbackDisplayLabels';
import type { FeedbackStatusDraft } from './FeedbackStatusActionBar';
import { triageQuestionsNote, triageQuestionsText } from '../lib/feedbackTriageNote';

type CultureT = ReturnType<typeof useCultureT>;

const errorMessage = (error: unknown, t: CultureT): string =>
  error instanceof FeedbackApiError && error.message ? error.message : t('feedback.triage.error');

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-1.5 rounded-lg border border-slate-200 p-2">
    <h3 className="text-xs font-semibold text-slate-700">{title}</h3>
    {children}
  </section>
);

const Reason: React.FC<{ text: string }> = ({ text }) => (
  text ? <DirectionalText as="p" text={text} className="text-xs text-slate-500" /> : null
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
      setError(errorMessage(err, t));
    } finally {
      setLoading(false);
    }
  }, [t, ticket.id]);

  useEffect(() => {
    void suggest();
  }, [suggest]);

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
      title={t('feedback.triage.title')}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            {t('actions.close')}
          </AppButton>
          <AppButton intent="secondary" size="sm" disabled={loading} onClick={() => void suggest()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            {t('feedback.triage.again')}
          </AppButton>
        </>
      )}
    >
      <div className="space-y-3">
        <p className="text-[11px] text-slate-500">{t('feedback.triage.note')}</p>
        {loading ? <p className="text-sm text-slate-500">{t('feedback.triage.loading')}</p> : null}
        {error ? <p className="text-xs text-rose-600">{error}</p> : null}
        {!loading && empty ? <p className="text-sm text-slate-600">{t('feedback.triage.none')}</p> : null}

        {!loading && triage && triage.duplicates.length > 0 ? (
          <Section title={t('feedback.triage.duplicates')}>
            <ul className="space-y-2">
              {triage.duplicates.map((duplicate) => (
                <li key={duplicate.ticketId} className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <DirectionalText
                      as="p"
                      text={`#${duplicate.ticketId} · ${duplicate.title}`}
                      className="text-sm text-slate-800"
                    />
                    <p className="text-[11px] text-slate-500">{feedbackStatusLabel(t, duplicate.status)}</p>
                    <Reason text={duplicate.reason} />
                  </div>
                  {targets.includes('DUPLICATE') ? (
                    <AppButton
                      type="button"
                      intent="utility"
                      size="sm"
                      disabled={busy}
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
            <p className="text-[11px] text-slate-500">{t('feedback.triage.mergeHint')}</p>
          </Section>
        ) : null}

        {!loading && triage?.subject ? (
          <Section title={t('feedback.triage.subject')}>
            <DirectionalText as="p" text={triage.subject.label} className="text-sm text-slate-800" />
            <Reason text={triage.subject.reason} />
          </Section>
        ) : null}

        {!loading && priority && priorityChanges ? (
          <Section title={t('feedback.triage.priority')}>
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-sm text-slate-800">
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
                  disabled={busy}
                  onClick={() => {
                    void onChangeStatus({ status: ticket.status, priority: priority.priority });
                    onClose();
                  }}
                >
                  {t('feedback.triage.usePriority')}
                </AppButton>
              ) : null}
            </div>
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
                  disabled={busy || !triageQuestionsNote(questions)}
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
