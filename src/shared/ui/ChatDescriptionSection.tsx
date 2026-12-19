import React, { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useCultureT } from '../../core/culture/CultureContext';
import {
  CHAT_DESCRIPTION_LANGUAGES,
  emptyChatDescription,
  type ChatDescription,
  type ChatDescriptionLanguage,
  type DescriptionProblem,
  type DraftChatDescriptionRequest,
} from '../api/contracts/api-catalog/chatDescription';
import { useDraftChatDescriptionMutation } from '../api/queries/apiCatalog';
import { AppButton } from './AppButton';
import { FormField, FormSection } from './FormSection';
import { UiInput, UiTextarea } from './HeroFieldControls';

const TITLE_LABEL_KEYS: Record<ChatDescriptionLanguage, string> = {
  en: 'chatDescription.titleEn',
  fa: 'chatDescription.titleFa',
  ar: 'chatDescription.titleAr',
};

const EXAMPLES_LABEL_KEYS: Record<ChatDescriptionLanguage, string> = {
  en: 'chatDescription.examplesEn',
  fa: 'chatDescription.examplesFa',
  ar: 'chatDescription.examplesAr',
};

const TEXT_DIR: Record<ChatDescriptionLanguage, 'ltr' | 'rtl'> = { en: 'ltr', fa: 'rtl', ar: 'rtl' };

export type ChatDescriptionSectionProps = {
  value: ChatDescription | null | undefined;
  onChange: (next: ChatDescription) => void;
  /** The API as the builder has it now; null while it cannot be drafted yet. */
  buildDraftRequest: () => DraftChatDescriptionRequest | null;
  disabled?: boolean;
};

/**
 * #31 Phase 2 (decision 13) — the chat description of an API made at runtime (Server Function
 * editor, Data API endpoint editor). The builder writes it, or lets the assistant draft it and then
 * reviews it; saving or publishing sends it with the API and is refused while it fails the bar.
 */
export const ChatDescriptionSection: React.FC<ChatDescriptionSectionProps> = ({
  value,
  onChange,
  buildDraftRequest,
  disabled = false,
}) => {
  const t = useCultureT();
  const draftMutation = useDraftChatDescriptionMutation();
  const [problems, setProblems] = useState<DescriptionProblem[] | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [inputFields, setInputFields] = useState<string[]>([]);
  const [outputFields, setOutputFields] = useState<string[]>([]);
  const description = value ?? emptyChatDescription();

  const update = (patch: Partial<ChatDescription>) => onChange({ ...description, ...patch });

  const fieldNames = [...new Set([...inputFields, ...Object.keys(description.fields ?? {})])];
  const outputNames = [...new Set([...outputFields, ...Object.keys(description.outputFields ?? {})])];

  const draft = async () => {
    const request = buildDraftRequest();
    if (!request) return;
    setDraftError(null);
    try {
      const result = await draftMutation.mutateAsync(request);
      onChange(result.description);
      setProblems(result.problems);
      setInputFields(result.target.inputFields);
      setOutputFields(result.target.outputFields);
    } catch (error) {
      setDraftError(error instanceof Error && error.message ? error.message : t('chatDescription.draftFailed'));
    }
  };

  return (
    <FormSection
      title={t('chatDescription.title')}
      hint={t('chatDescription.hint')}
      ink="accent"
      headerExtra={(
        <AppButton
          intent="secondary"
          size="sm"
          onClick={() => { void draft(); }}
          disabled={disabled || draftMutation.isPending}
          data-testid="chat-description-draft"
        >
          {draftMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {t(draftMutation.isPending ? 'chatDescription.drafting' : 'chatDescription.draft')}
        </AppButton>
      )}
    >
      {draftError ? <p className="text-[11px] text-rose-700" role="alert">{draftError}</p> : null}
      {problems ? (
        problems.length > 0 ? (
          <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900" data-testid="chat-description-problems">
            <p className="font-semibold">{t('chatDescription.problems')}</p>
            <ul className="list-disc ps-4" dir="ltr">
              {problems.map((item) => <li key={`${item.point}:${item.problem}`}>{item.problem}</li>)}
            </ul>
          </div>
        ) : (
          <p className="text-[11px] text-emerald-700" data-testid="chat-description-complete">{t('chatDescription.complete')}</p>
        )
      ) : null}

      <FormField label={t('chatDescription.summary')} hint={t('chatDescription.summaryHint')} required>
        <UiInput
          size="sm"
          dir="ltr"
          aiAssist={false}
          value={description.summary}
          disabled={disabled}
          ariaLabel={t('chatDescription.summary')}
          onChange={(event) => update({ summary: event.target.value })}
        />
      </FormField>
      <FormField label={t('chatDescription.purpose')} hint={t('chatDescription.purposeHint')} required>
        <UiTextarea
          size="sm"
          rows={2}
          dir="ltr"
          aiAssist={false}
          value={description.purpose}
          disabled={disabled}
          ariaLabel={t('chatDescription.purpose')}
          onChange={(event) => update({ purpose: event.target.value })}
        />
      </FormField>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {CHAT_DESCRIPTION_LANGUAGES.map((language) => (
          <FormField key={language} label={t(TITLE_LABEL_KEYS[language])} required>
            <UiInput
              size="sm"
              dir={TEXT_DIR[language]}
              aiAssist={false}
              value={description.title[language]}
              disabled={disabled}
              ariaLabel={t(TITLE_LABEL_KEYS[language])}
              onChange={(event) => update({ title: { ...description.title, [language]: event.target.value } })}
            />
          </FormField>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {CHAT_DESCRIPTION_LANGUAGES.map((language) => (
          <FormField key={language} label={t(EXAMPLES_LABEL_KEYS[language])} hint={t('chatDescription.examplesHint')} required>
            <UiTextarea
              size="sm"
              rows={3}
              dir={TEXT_DIR[language]}
              aiAssist={false}
              value={description.examples[language].join('\n')}
              disabled={disabled}
              ariaLabel={t(EXAMPLES_LABEL_KEYS[language])}
              onChange={(event) => update({ examples: { ...description.examples, [language]: event.target.value.split('\n') } })}
            />
          </FormField>
        ))}
      </div>

      {fieldNames.length > 0 ? (
        <div className="space-y-1.5" data-testid="chat-description-fields">
          <p className="text-[11px] font-semibold text-slate-600">{t('chatDescription.fields')}</p>
          {fieldNames.map((name) => (
            <FormField key={name} label={name}>
              <UiInput
                size="sm"
                dir="ltr"
                aiAssist={false}
                value={description.fields?.[name] ?? ''}
                disabled={disabled}
                ariaLabel={name}
                onChange={(event) => update({ fields: { ...description.fields, [name]: event.target.value } })}
              />
            </FormField>
          ))}
        </div>
      ) : null}

      {outputNames.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-600">{t('chatDescription.outputFields')}</p>
          {outputNames.map((name) => (
            <FormField key={name} label={name}>
              <UiInput
                size="sm"
                dir="ltr"
                aiAssist={false}
                value={description.outputFields?.[name] ?? ''}
                disabled={disabled}
                ariaLabel={name}
                onChange={(event) => update({ outputFields: { ...description.outputFields, [name]: event.target.value } })}
              />
            </FormField>
          ))}
        </div>
      ) : null}
    </FormSection>
  );
};
