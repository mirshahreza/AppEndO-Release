import React, { useEffect, useMemo, useState } from 'react';
import { Ban, Check, CircleSlash, RotateCcw, Send } from 'lucide-react';
import type {
  DbEnrichmentAnswerType,
  DbEnrichmentReviewAction,
  DbEnrichmentReviewGroup,
  DbEnrichmentReviewResult,
} from '../../../shared/api/contracts/db-enrichment';
import { formatDbEnrichmentError, useReviewDbEnrichmentQuestionsMutation } from '../../../shared/api/queries/dbEnrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  DIVIDE_SUBTLE_CLASS,
  NEUTRAL_BADGE_TONE_CLASS,
  SHADOW_RAISED,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
  UiCheckbox,
  UiTextarea,
  showAppFeedbackToast,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { BADGE_BASE_CLASS, OBJECT_TYPE_LABEL_KEY } from '../utils/dbEnrichmentLabels';
import { ENRICHMENT_QUESTION_KIND_LABEL_KEY } from './dataEnrichmentQuestionGridColumns';

/** What the review tab's keyboard shortcuts can ask of the card that has the focus. */
export type DbEnrichmentReviewCardShortcuts = {
  focusAnswer: () => void;
  confirm: () => void;
  dismiss: () => void;
  retry: () => void;
};

const ANSWER_TYPE_LABEL_KEY: Record<DbEnrichmentAnswerType, string> = {
  confirm: 'dbEnrichment.review.answerType.confirm',
  choice: 'dbEnrichment.review.answerType.choice',
  text: 'dbEnrichment.review.answerType.text',
};

const ANSWER_TYPE_BADGE_CLASS: Record<DbEnrichmentAnswerType, string> = {
  confirm: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  choice: 'border-sky-200 bg-sky-50 text-sky-700',
  text: NEUTRAL_BADGE_TONE_CLASS,
};

const percent = (value: number): string => `${Math.round(Math.min(1, value) * 100)}%`;

/**
 * #112 Phase 3 — one group of similar review questions: the same column name and kind across
 * objects. Every member starts checked; unchecking one leaves it out (an exception). One answer,
 * a confirmation of the engine's drafts, a hint to try again, out of scope or dismiss applies to
 * the checked members.
 */
export const DbEnrichmentReviewCard: React.FC<{
  dataSourceId: string;
  group: DbEnrichmentReviewGroup;
  active: boolean;
  onActivate: () => void;
  shortcutsRef: React.MutableRefObject<DbEnrichmentReviewCardShortcuts | null>;
}> = ({ dataSourceId, group, active, onActivate, shortcutsRef }) => {
  const t = useCultureT();
  const mutation = useReviewDbEnrichmentQuestionsMutation(dataSourceId);
  const memberIds = useMemo(() => group.members.map((member) => member.questionId), [group.members]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(memberIds));
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const answerId = `db-enrichment-review-answer-${group.key}`;
  const hintId = `db-enrichment-review-hint-${group.key}`;

  useEffect(() => setSelected(new Set(memberIds)), [memberIds]);

  const chosen = group.members.filter((member) => selected.has(member.questionId));
  const candidates = [...new Set(group.members.flatMap((member) => member.candidates))];
  const hasDraft = chosen.some((member) => member.draft);
  const busy = mutation.isPending;
  const title = group.columnName ?? group.members[0].objectName;

  const report = (result: DbEnrichmentReviewResult) => {
    const parts = [t('dbEnrichment.review.done').replace('{count}', String(result.done))];
    if (result.propagated > 0) parts.push(t('dbEnrichment.review.propagated').replace('{count}', String(result.propagated)));
    if (result.skipped.length > 0) parts.push(t('dbEnrichment.review.skipped').replace('{count}', String(result.skipped.length)));
    if (result.runId !== null) parts.push(t('dbEnrichment.review.retryStarted').replace('{id}', String(result.runId)));
    showAppFeedbackToast(parts.join(' '), { type: result.done > 0 ? 'success' : 'warning' });
  };

  const act = (action: DbEnrichmentReviewAction, extra: { answer?: string; hint?: string } = {}) => {
    if (busy || chosen.length === 0) return;
    mutation.mutate(
      { questionIds: chosen.map((member) => member.questionId), action, ...extra },
      {
        onSuccess: (result) => {
          report(result);
          setAnswer('');
          setHint(null);
        },
        onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
      },
    );
  };

  const submitAnswer = () => { if (answer.trim()) act('answer', { answer: answer.trim() }); };
  const confirm = () => { if (hasDraft) act('confirm'); };
  const startRetry = () => {
    setHint((current) => current ?? '');
    window.setTimeout(() => document.getElementById(hintId)?.focus(), 0);
  };

  useEffect(() => {
    if (!active) return undefined;
    shortcutsRef.current = {
      focusAnswer: () => document.getElementById(answerId)?.focus(),
      confirm,
      dismiss: () => act('dismiss'),
      retry: startRetry,
    };
    return () => { shortcutsRef.current = null; };
  });

  const submitOnCtrlEnter = (send: () => void) => (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      send();
    }
    if (event.key === 'Escape') (event.target as HTMLTextAreaElement).blur();
  };

  return (
    <section
      className={cn(
        'rounded-lg border p-3 transition-shadow',
        SURFACE_BG_CLASS,
        active ? cn('border-primary-300 ring-1 ring-primary-200', SHADOW_RAISED) : BORDER_DEFAULT_CLASS,
      )}
      onFocusCapture={onActivate}
      onMouseDown={onActivate}
      data-testid={`db-enrichment-review-card-${group.key}`}
      data-active={active ? 'true' : undefined}
    >
      <header className="flex flex-wrap items-center gap-2">
        <h3 className={cn('font-mono text-sm font-semibold', TEXT_STRONG_CLASS)}>{title}</h3>
        <span className={`${BADGE_BASE_CLASS} ${NEUTRAL_BADGE_TONE_CLASS}`}>{t(ENRICHMENT_QUESTION_KIND_LABEL_KEY[group.kind])}</span>
        {group.members.length > 1 ? (
          <span className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('dbEnrichment.review.inObjects').replace('{count}', String(group.members.length))}</span>
        ) : null}
        <span className={cn('ms-auto text-xs font-semibold', TEXT_MUTED_CLASS)} title={t('dbEnrichment.review.priorityHint')}>
          {t('dbEnrichment.review.priority').replace('{value}', percent(group.priority))}
        </span>
      </header>
      <p className={cn('mt-1 text-xs', TEXT_SECONDARY_CLASS)}>{group.members[0].question}</p>

      <ul className={cn('mt-2 flex flex-col divide-y rounded-md border', DIVIDE_SUBTLE_CLASS, BORDER_SUBTLE_CLASS)}>
        {group.members.map((member) => (
          <li key={member.questionId} className="flex items-start gap-2 px-2 py-1.5" data-testid={`db-enrichment-review-member-${member.questionId}`}>
            <UiCheckbox
              checked={selected.has(member.questionId)}
              ariaLabel={t('dbEnrichment.review.includeAria').replace('{name}', `${member.objectName}.${member.columnName ?? ''}`)}
              onChange={(event) => setSelected((current) => {
                const next = new Set(current);
                if (event.target.checked) next.add(member.questionId); else next.delete(member.questionId);
                return next;
              })}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={cn('font-mono text-xs', TEXT_STRONG_CLASS)}>{member.objectName}</span>
                <span className={cn('text-xs', TEXT_SUBTLE_CLASS)}>{t(OBJECT_TYPE_LABEL_KEY[member.objectType])}</span>
                <span className={`${BADGE_BASE_CLASS} ${ANSWER_TYPE_BADGE_CLASS[member.answerType]}`}>{t(ANSWER_TYPE_LABEL_KEY[member.answerType])}</span>
                <span className={cn('ms-auto text-xs tabular-nums', TEXT_SUBTLE_CLASS)}>{percent(member.priority)}</span>
              </div>
              {member.draft ? (
                <p className={cn('mt-0.5 text-xs', TEXT_DEFAULT_CLASS)}><span className={TEXT_SUBTLE_CLASS}>{t('dbEnrichment.review.draft')}: </span>{member.draft}</p>
              ) : null}
              {member.hint ? (
                <p className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}><span className={TEXT_SUBTLE_CLASS}>{t('dbEnrichment.review.lastHint')}: </span>{member.hint}</p>
              ) : null}
              {member.reason[0] ? <p className={cn('mt-0.5 text-xs', TEXT_SUBTLE_CLASS)}>{member.reason[0]}</p> : null}
            </div>
          </li>
        ))}
      </ul>

      {candidates.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="db-enrichment-review-candidates">
          <span className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('dbEnrichment.review.candidates')}:</span>
          {candidates.map((candidate) => (
            <AppButton key={candidate} intent="utility" size="sm" disabled={busy} onClick={() => setAnswer(candidate)}>
              {candidate}
            </AppButton>
          ))}
        </div>
      ) : null}

      <div className="mt-2">
        <UiTextarea
          aiAssist={false}
          id={answerId}
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          onKeyDown={submitOnCtrlEnter(submitAnswer)}
          placeholder={t('dbEnrichment.review.answerPlaceholder')}
          ariaLabel={t('dbEnrichment.review.answerAria').replace('{name}', title)}
          rows={2}
          disabled={busy}
        />
      </div>

      {hint !== null ? (
        <div className="mt-2 flex flex-col gap-1.5" data-testid="db-enrichment-review-hint">
          <UiTextarea
            aiAssist={false}
            id={hintId}
            value={hint}
            onChange={(event) => setHint(event.target.value)}
            onKeyDown={submitOnCtrlEnter(() => { if (hint.trim()) act('retry', { hint: hint.trim() }); })}
            placeholder={t('dbEnrichment.review.hintPlaceholder')}
            ariaLabel={t('dbEnrichment.review.hintAria').replace('{name}', title)}
            rows={2}
            disabled={busy}
          />
          <div className="flex justify-end gap-1.5">
            <AppButton intent="cancel" size="sm" disabled={busy} onClick={() => setHint(null)}>{t('dbEnrichment.review.cancel')}</AppButton>
            <AppButton intent="primary" size="sm" disabled={busy || !hint.trim() || chosen.length === 0} onClick={() => act('retry', { hint: hint.trim() })}>
              <RotateCcw className="h-3.5 w-3.5" />
              {t('dbEnrichment.review.retrySend')}
            </AppButton>
          </div>
        </div>
      ) : null}

      <footer className="mt-2 flex flex-wrap items-center gap-1.5">
        <AppButton intent="primary" size="sm" disabled={busy || !answer.trim() || chosen.length === 0} onClick={submitAnswer}>
          <Send className="h-3.5 w-3.5" />
          {t('dbEnrichment.review.answerAction').replace('{count}', String(chosen.length))}
        </AppButton>
        <AppButton intent="confirm" size="sm" disabled={busy || !hasDraft} onClick={confirm}>
          <Check className="h-3.5 w-3.5" />
          {t('dbEnrichment.review.confirmAction')}
        </AppButton>
        <AppButton intent="secondary" size="sm" disabled={busy || chosen.length === 0 || hint !== null} onClick={startRetry}>
          <RotateCcw className="h-3.5 w-3.5" />
          {t('dbEnrichment.review.retryAction')}
        </AppButton>
        <span className="ms-auto flex gap-1.5">
          <AppButton intent="destructive-soft" size="sm" disabled={busy || chosen.length === 0} onClick={() => act('out-of-scope')} title={t('dbEnrichment.review.outOfScopeHint')}>
            <Ban className="h-3.5 w-3.5" />
            {t('dbEnrichment.review.outOfScopeAction')}
          </AppButton>
          <AppButton intent="utility" size="sm" disabled={busy || chosen.length === 0} onClick={() => act('dismiss')}>
            <CircleSlash className="h-3.5 w-3.5" />
            {t('dbEnrichment.review.dismissAction')}
          </AppButton>
        </span>
      </footer>
    </section>
  );
};
