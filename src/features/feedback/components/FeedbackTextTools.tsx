import React, { useCallback, useEffect, useState } from 'react';
import { Copy, FileText, Languages, RefreshCw } from 'lucide-react';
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
import { feedbackApi, FeedbackApiError } from '../../../shared/feedback/feedbackApi';
import { useFeedbackTextToolsAvailable } from '../hooks/useFeedbackTextToolsAvailable';
import { formatWorkTextForCopy } from '../lib/feedbackWorkTextCopy';

type CultureT = ReturnType<typeof useCultureT>;

const LANGUAGE_LABEL_KEYS: Record<FeedbackTextToolLanguage, string> = {
  fa: 'feedback.textTools.language.fa',
  ar: 'feedback.textTools.language.ar',
  en: 'feedback.textTools.language.en',
};

type WorkTextDraft =
  | { outcome: 'READY'; title: string; description: string; criteria: string }
  | { outcome: 'NEEDS_INFO'; questions: string[] };

const errorMessage = (error: unknown, t: CultureT): string =>
  error instanceof FeedbackApiError && error.message ? error.message : t('feedback.textTools.error');

const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

const TemporaryNote: React.FC<{ t: CultureT }> = ({ t }) => (
  <p className="text-[11px] text-slate-500">{t('feedback.textTools.temporaryNote')}</p>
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
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  const authorOf = (messageId: string): string =>
    ticket.messages.find((message) => message.id === messageId)?.authorDisplayName ?? '';

  return (
    <CreateEditModalShell
      title={t('feedback.textTools.translateTitle')}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            {t('actions.close')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={busy} onClick={() => void run()}>
            <Languages className="h-3.5 w-3.5" aria-hidden />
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
        {error ? <p className="text-xs text-rose-600">{error}</p> : null}
        {result ? (
          <div className="space-y-2">
            <DirectionalText as="h3" text={result.title} className="text-sm font-semibold text-slate-900" />
            {result.messages.map((message) => (
              <div key={message.id} className="rounded-md border border-slate-200 p-2">
                {authorOf(message.id) ? (
                  <p className="pb-1 text-[11px] font-medium text-slate-500">{authorOf(message.id)}</p>
                ) : null}
                <DirectionalText as="p" text={message.body} className="whitespace-pre-wrap text-sm text-slate-800" />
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
      setError(errorMessage(err, t));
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
    setCopied(await copyText(text));
  };

  const edit = (patch: Partial<{ title: string; description: string; criteria: string }>) => {
    setCopied(false);
    setDraft((current) => (current?.outcome === 'READY' ? { ...current, ...patch } : current));
  };

  return (
    <CreateEditModalShell
      title={t('feedback.textTools.workTextTitle')}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            {t('actions.close')}
          </AppButton>
          <AppButton intent="secondary" size="sm" disabled={busy} onClick={() => void prepare()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            {t('feedback.textTools.regenerate')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={busy || !draft} onClick={() => void copyDraft()}>
            <Copy className="h-3.5 w-3.5" aria-hidden />
            {copied ? t('feedback.textTools.copied') : t('feedback.textTools.copy')}
          </AppButton>
        </>
      )}
    >
      <div className="space-y-3">
        <TemporaryNote t={t} />
        {busy ? <p className="text-sm text-slate-500">{t('feedback.textTools.preparing')}</p> : null}
        {error ? <p className="text-xs text-rose-600">{error}</p> : null}
        {!busy && draft?.outcome === 'NEEDS_INFO' ? (
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/80 p-2">
            <p className="text-xs font-medium text-amber-900">{t('feedback.textTools.needsInfo')}</p>
            <ul className="list-disc space-y-1 ps-5">
              {draft.questions.map((question) => (
                <li key={question}>
                  <DirectionalText as="span" text={question} className="text-sm text-slate-800" />
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-slate-600">{t('feedback.textTools.needsInfoHint')}</p>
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
            <p className="text-[11px] text-slate-500">{t('feedback.textTools.criteriaHint')}</p>
          </>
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
