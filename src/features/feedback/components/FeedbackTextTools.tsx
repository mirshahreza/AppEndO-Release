import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, FileText, Languages, Loader2, RefreshCw, X } from 'lucide-react';
import {
  AppButton,
  CreateEditModalShell,
  DirectionalText,
  FormField,
  UiInput,
  UiSegmentedControl,
  UiTextarea,
} from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { FEEDBACK_TEXT_TOOL_LANGUAGES } from '../../../shared/api/contracts/feedback/constants';
import type {
  FeedbackTextToolLanguage,
  FeedbackTicketDetailDto,
  FeedbackTranslationDto,
} from '../../../shared/api/contracts/feedback/types';
import { feedbackApi } from '../../../shared/feedback/feedbackApi';
import { useFeedbackTextToolsAvailable } from '../hooks/useFeedbackTextToolsAvailable';
import { feedbackErrorMessage } from '../lib/feedbackErrorMessage';
import { formatWorkTextForCopy } from '../lib/feedbackWorkTextCopy';
import { cn } from '../../../lib/utils';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type CultureT = ReturnType<typeof useCultureT>;

const LANGUAGE_LABEL_KEYS: Record<FeedbackTextToolLanguage, string> = {
  fa: 'feedback.textTools.language.fa',
  ar: 'feedback.textTools.language.ar',
  en: 'feedback.textTools.language.en',
};

type WorkTextDraft =
  | { outcome: 'READY'; title: string; description: string; criteria: string }
  | { outcome: 'NEEDS_INFO'; questions: string[] };

const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

const TemporaryNote: React.FC<{ t: CultureT }> = ({ t }) => (
  <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('feedback.textTools.temporaryNote')}</p>
);

const TranslateDialog: React.FC<{ ticket: FeedbackTicketDetailDto; onClose: () => void }> = ({ ticket, onClose }) => {
  const t = useCultureT();
  const [language, setLanguage] = useState<FeedbackTextToolLanguage>('fa');
  const [result, setResult] = useState<FeedbackTranslationDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await feedbackApi.translate(ticket.id, language);
      setResult(response.translation);
    } catch (err) {
      setError(feedbackErrorMessage(err, t, 'feedback.textTools.error'));
    } finally {
      setBusy(false);
    }
  };

  const authorOf = (messageId: string): string =>
    ticket.messages.find((message) => message.id === messageId)?.authorDisplayName ?? '';

  return (
    <CreateEditModalShell
      ariaLabel={t('feedback.textTools.translateTitle')}
      title={(
        <span className="flex items-center gap-2">
          <Languages className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {t('feedback.textTools.translateTitle')}
        </span>
      )}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.close')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={busy} onClick={() => void run()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Languages className="h-3.5 w-3.5" aria-hidden />}
            {busy ? t('feedback.textTools.translating') : t('feedback.textTools.translate')}
          </AppButton>
        </>
      )}
    >
      <div className="space-y-3">
        <UiSegmentedControl
          ariaLabel={t('feedback.textTools.language')}
          width="fit"
          selectedKey={language}
          isDisabled={busy}
          onSelectionChange={(key) => {
            setLanguage(key as FeedbackTextToolLanguage);
            setResult(null);
          }}
          items={FEEDBACK_TEXT_TOOL_LANGUAGES.map((id) => ({ id, label: t(LANGUAGE_LABEL_KEYS[id]) }))}
        />
        <TemporaryNote t={t} />
        {error ? <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p> : null}
        {result ? (
          <div className="space-y-2">
            <DirectionalText as="h3" text={result.title} className={cn('text-sm font-semibold', TEXT_STRONG_CLASS)} />
            {result.messages.map((message) => (
              <div key={message.id} className={cn('border-t pt-2', BORDER_SUBTLE_CLASS)}>
                {authorOf(message.id) ? (
                  <p className={cn('pb-1 text-xs font-normal', TEXT_MUTED_CLASS)}>{authorOf(message.id)}</p>
                ) : null}
                <DirectionalText as="p" text={message.body} className={cn('whitespace-pre-wrap text-sm', TEXT_STRONG_CLASS)} />
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};

const WorkTextDialog: React.FC<{ ticket: FeedbackTicketDetailDto; onClose: () => void }> = ({ ticket, onClose }) => {
  const t = useCultureT();
  const [draft, setDraft] = useState<WorkTextDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const prepare = useCallback(async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const { workText } = await feedbackApi.prepareWorkText(ticket.id);
      setDraft(workText.outcome === 'READY'
        ? {
          outcome: 'READY',
          title: workText.title,
          description: workText.description,
          criteria: workText.acceptanceCriteria.join('\n'),
        }
        : { outcome: 'NEEDS_INFO', questions: workText.questions });
    } catch (err) {
      setError(feedbackErrorMessage(err, t, 'feedback.textTools.error'));
    } finally {
      setBusy(false);
    }
  }, [t, ticket.id]);

  useEffect(() => {
    void prepare();
  }, [prepare]);

  const copyDraft = async () => {
    if (!draft) return;
    const text = draft.outcome === 'READY'
      ? formatWorkTextForCopy(draft, t('feedback.textTools.acceptanceCriteria'))
      : draft.questions.join('\n');
    const ok = await copyText(text);
    setCopied(ok);
    setCopyFailed(!ok);
  };

  const edit = (patch: Partial<{ title: string; description: string; criteria: string }>) => {
    setCopied(false);
    setDraft((current) => (current?.outcome === 'READY' ? { ...current, ...patch } : current));
  };

  return (
    <CreateEditModalShell
      ariaLabel={t('feedback.textTools.workTextTitle')}
      title={(
        <span className="flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {t('feedback.textTools.workTextTitle')}
        </span>
      )}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="secondary" size="sm" className="me-auto" disabled={busy} onClick={() => void prepare()}>
            <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} aria-hidden />
            {t('feedback.textTools.regenerate')}
          </AppButton>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.close')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={busy || !draft} onClick={() => void copyDraft()}>
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
            {copied ? t('feedback.textTools.copied') : t('feedback.textTools.copy')}
          </AppButton>
        </>
      )}
    >
      <div className="space-y-3">
        <TemporaryNote t={t} />
        {busy ? <p className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('feedback.textTools.preparing')}
          </p> : null}
        {error ? <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p> : null}
        {!busy && draft?.outcome === 'NEEDS_INFO' ? (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-amber-700">{t('feedback.textTools.needsInfo')}</p>
            <ul className="list-disc space-y-1 ps-5">
              {draft.questions.map((question) => (
                <li key={question}>
                  <DirectionalText as="span" text={question} className={cn('text-sm', TEXT_STRONG_CLASS)} />
                </li>
              ))}
            </ul>
            <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('feedback.textTools.needsInfoHint')}</p>
          </div>
        ) : null}
        {!busy && draft?.outcome === 'READY' ? (
          <>
            <FormField label={t('feedback.textTools.title')}>
              <UiInput
                size="sm"
                aiAssist={false}
                value={draft.title}
                onChange={(event) => edit({ title: event.target.value })}
                aria-label={t('feedback.textTools.title')}
              />
            </FormField>
            <FormField label={t('feedback.textTools.description')}>
              <UiTextarea
                size="sm"
                rows={6}
                aiAssist={false}
                value={draft.description}
                onChange={(event) => edit({ description: event.target.value })}
                ariaLabel={t('feedback.textTools.description')}
              />
            </FormField>
            <FormField label={t('feedback.textTools.acceptanceCriteria')}>
              <UiTextarea
                size="sm"
                rows={5}
                aiAssist={false}
                value={draft.criteria}
                onChange={(event) => edit({ criteria: event.target.value })}
                ariaLabel={t('feedback.textTools.acceptanceCriteria')}
              />
            </FormField>
            <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('feedback.textTools.criteriaHint')}</p>
          </>
        ) : null}
        {copyFailed ? (
          <p role="alert" className="text-xs font-semibold text-rose-600">{t('feedback.textTools.copyFailed')}</p>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};

type FeedbackTextToolsProps = {
  ticket: FeedbackTicketDetailDto;
  disabled?: boolean;
};

/**
 * Inbox text tools (#440): translate the ticket, or prepare a Persian work text from it. Results
 * stay in this dialog only and are never saved. Hidden when no AI model is configured; status
 * changes (Approve / Ship) never depend on them.
 */
export const FeedbackTextTools: React.FC<FeedbackTextToolsProps> = ({ ticket, disabled = false }) => {
  const t = useCultureT();
  const available = useFeedbackTextToolsAvailable(ticket.pageKey);
  const [open, setOpen] = useState<'translate' | 'work-text' | null>(null);

  if (!available) return null;

  return (
    <>
      <div className="flex flex-wrap gap-1">
        <AppButton type="button" intent="utility" size="sm" disabled={disabled} onClick={() => setOpen('translate')}>
          <Languages className="h-3.5 w-3.5" aria-hidden />
          {t('feedback.textTools.translate')}
        </AppButton>
        <AppButton type="button" intent="utility" size="sm" disabled={disabled} onClick={() => setOpen('work-text')}>
          <FileText className="h-3.5 w-3.5" aria-hidden />
          {t('feedback.textTools.workText')}
        </AppButton>
      </div>
      {open === 'translate' ? <TranslateDialog key={ticket.id} ticket={ticket} onClose={() => setOpen(null)} /> : null}
      {open === 'work-text' ? <WorkTextDialog key={ticket.id} ticket={ticket} onClose={() => setOpen(null)} /> : null}
    </>
  );
};
