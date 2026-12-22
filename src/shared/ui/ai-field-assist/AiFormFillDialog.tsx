import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Mic, MicOff, Sparkles } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type {
  EuaAssistSurface,
  EuaExtractedFieldValue,
  EuaFieldAssistFillMode,
  EuaFieldMapEntry,
} from '../../api/contracts/ai/euaFieldAssist';
import { fillFormFromText } from '../../api/queries/euaFieldAssist';
import { formatDeleteErrorMessage } from '../../api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../operations/operationsI18n';
import { extractFieldValuesLocally } from './buildStructuredExtractPrompt';
import { filterEuaFieldsBySection } from './buildFillFormPrompt';
import { useBrowserSpeechRecognition } from './useBrowserSpeechRecognition';
import { buildVoiceFillSummary, useBrowserTextToSpeech } from './useBrowserTextToSpeech';
import { useIsEuaCapabilityEnabled } from './useEuaCapability';
import { AppButton } from '../AppButton';
import { ConfirmDialogShell } from '../ConfirmDialogShell';
import { FormField } from '../FormSection';
import { UiCheckboxChoice } from '../FormChoiceFields';
import { UiTextareaCore } from '../HeroFieldControls';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../neutralTones';
import { TYPE_EYEBROW_CLASS } from '../typographyRoles';

type ReviewRow = {
  name: string;
  label: string;
  currentValue: string;
  nextValue: string;
  selected: boolean;
};

export type AiFormFillDialogProps = {
  open: boolean;
  fields: EuaFieldMapEntry[];
  fillMode?: EuaFieldAssistFillMode;
  sectionId?: string;
  formId?: string;
  sectionTitle?: string;
  sectionDescription?: string;
  surface?: EuaAssistSurface;
  modelId?: string;
  disabled?: boolean;
  actionsEnabled?: boolean;
  enableVoice?: boolean;
  enableTtsConfirm?: boolean;
  title?: string;
  sourceLabel?: string;
  sourcePlaceholder?: string;
  onClose: () => void;
  onApply: (updates: EuaExtractedFieldValue[]) => void;
};

export const AiFormFillDialog: React.FC<AiFormFillDialogProps> = ({
  open,
  fields,
  fillMode = 'extract',
  sectionId,
  formId,
  sectionTitle,
  sectionDescription,
  surface = 'admin',
  modelId,
  disabled = false,
  actionsEnabled = false,
  enableVoice = false,
  enableTtsConfirm = false,
  title,
  sourceLabel,
  sourcePlaceholder,
  onClose,
  onApply,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const [sourceText, setSourceText] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewRows, setReviewRows] = useState<ReviewRow[]>([]);
  const scopedFields = useMemo(
    () => filterEuaFieldsBySection(fields, sectionId),
    [fields, sectionId],
  );
  const speech = useBrowserSpeechRecognition({
    onFinalTranscript: (text) => setSourceText(text),
  });
  const tts = useBrowserTextToSpeech();
  const voiceCapabilityEnabled = useIsEuaCapabilityEnabled('eua.voiceFormFill');
  const ttsCapabilityEnabled = useIsEuaCapabilityEnabled('eua.voiceTtsConfirm');

  const canRun = !disabled && actionsEnabled && Boolean(modelId) && scopedFields.length > 0;
  const hasReview = reviewRows.length > 0;
  const selectedCount = useMemo(
    () => reviewRows.filter((row) => row.selected).length,
    [reviewRows],
  );

  const dialogTitle = title ?? t(fillMode === 'narrative' ? 'aiAssist.fill.titleDescription' : 'aiAssist.fill.titleText');
  const label = sourceLabel ?? t(fillMode === 'narrative' ? 'aiAssist.fill.labelDescription' : 'aiAssist.fill.labelText');
  const placeholder = sourcePlaceholder ?? t(
    fillMode === 'narrative' ? 'aiAssist.fill.placeholderDescription' : 'aiAssist.fill.placeholderText',
  );
  const confirmLabel = hasReview
    ? interpolateOperationsTemplate(t('aiAssist.fill.applySelected'), { count: selectedCount.toLocaleString(locale) })
    : t(fillMode === 'narrative' ? 'aiAssist.fill.fillForm' : 'aiAssist.fill.findValues');

  useEffect(() => {
    if (open) {
      setSourceText('');
      setError(null);
      setReviewRows([]);
      setIsRunning(false);
    } else {
      speech.stop();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when dialog opens/closes only
  }, [open]);

  useEffect(() => {
    if (speech.transcript) {
      setSourceText(speech.transcript);
    }
  }, [speech.transcript]);

  const buildReviewRows = useCallback((entries: EuaExtractedFieldValue[]): ReviewRow[] => {
    const labelByName = new Map(scopedFields.map((field) => [field.name, field.label]));
    const currentByName = new Map(
      scopedFields.map((field) => [field.name, field.currentValue?.trim() ?? '']),
    );

    return entries.map((entry) => ({
      name: entry.name,
      label: labelByName.get(entry.name) ?? entry.name,
      currentValue: currentByName.get(entry.name) ?? '',
      nextValue: entry.value,
      selected: true,
    }));
  }, [scopedFields]);

  const handleExtract = useCallback(async () => {
    if (!canRun || !sourceText.trim()) {
      return;
    }

    setIsRunning(true);
    setError(null);

    try {
      const result = await fillFormFromText({
        text: sourceText,
        fields: scopedFields,
        mode: fillMode,
        sectionId,
        formId,
        sectionTitle,
        sectionDescription,
        modelId,
        surface,
      });

      setReviewRows(buildReviewRows(result.fields));
      if (result.fields.length === 0) {
        setError(t('aiAssist.fill.nothingFound'));
      }
    } catch (extractError) {
      const localFields = extractFieldValuesLocally(sourceText, scopedFields);
      if (localFields.length > 0) {
        setReviewRows(buildReviewRows(localFields));
        return;
      }

      setError(formatDeleteErrorMessage(extractError, t, 'aiAssist.fill.failed'));
      setReviewRows([]);
    } finally {
      setIsRunning(false);
    }
  }, [
    buildReviewRows,
    canRun,
    fillMode,
    formId,
    modelId,
    scopedFields,
    sectionDescription,
    sectionId,
    sectionTitle,
    sourceText,
    surface,
    t,
  ]);

  const handleApply = useCallback(() => {
    const updates = reviewRows
      .filter((row) => row.selected)
      .map((row) => ({ name: row.name, value: row.nextValue }));
    if (updates.length === 0) {
      return;
    }
    onApply(updates);

    if (enableTtsConfirm && ttsCapabilityEnabled && surface === 'published') {
      tts.speak(buildVoiceFillSummary(
        updates.map((entry) => ({
          label: scopedFields.find((field) => field.name === entry.name)?.label ?? entry.name,
          value: entry.value,
        })),
      ));
    }

    onClose();
  }, [
    enableTtsConfirm,
    onApply,
    onClose,
    reviewRows,
    scopedFields,
    surface,
    tts,
    ttsCapabilityEnabled,
  ]);

  const showVoice = enableVoice && voiceCapabilityEnabled && surface === 'published';

  return (
    <ConfirmDialogShell
      open={open}
      title={dialogTitle}
      icon={<Sparkles className="h-4 w-4" />}
      iconToneClassName="text-indigo-600"
      size="md"
      onClose={onClose}
      onConfirm={hasReview ? handleApply : () => { void handleExtract(); }}
      confirmIntent="primary"
      confirmLabel={confirmLabel}
      confirmIcon={hasReview ? undefined : <Sparkles className="h-3.5 w-3.5" />}
      confirmingLabel={t('aiAssist.working')}
      initialFocus={showVoice ? 'cancel' : 'none'}
      isConfirming={isRunning}
      confirmDisabled={hasReview ? selectedCount === 0 : !canRun || !sourceText.trim()}
      error={error ?? (speech.error ? t('aiAssist.voice.failed') : undefined)}
      bodyClassName="w-full min-w-0 space-y-3"
    >
      {showVoice ? (
        <div className="flex flex-wrap items-center gap-2">
          <AppButton
            intent={speech.isListening ? 'destructive-soft' : 'utility'}
            size="sm"
            disabled={!canRun || isRunning || !speech.supported}
            onClick={() => {
              if (speech.isListening) {
                speech.stop();
              } else {
                speech.start();
              }
            }}
          >
            {speech.isListening ? <MicOff className="h-3.5 w-3.5" aria-hidden /> : <Mic className="h-3.5 w-3.5" aria-hidden />}
            {t(speech.isListening ? 'aiAssist.voice.stop' : 'aiAssist.voice.start')}
          </AppButton>
          {!speech.supported ? (
            <p className={cn('text-start text-xs', TEXT_SECONDARY_CLASS)}>{t('aiAssist.voice.unsupported')}</p>
          ) : null}
        </div>
      ) : null}

      <FormField label={label} className="w-full min-w-0">
        <UiTextareaCore
          className="block w-full min-w-0"
          rows={5}
          autoFocus={!showVoice}
          value={sourceText}
          disabled={isRunning}
          onChange={(event) => setSourceText(event.target.value)}
          placeholder={placeholder}
          aiAssist={false}
        />
      </FormField>

      {!canRun ? (
        <p className={cn('ps-[4px] text-start text-xs', TEXT_SECONDARY_CLASS)}>
          {t('aiAssist.noModel')}
        </p>
      ) : null}

      {hasReview ? (
        <div className="space-y-2">
          <p className={cn('ps-[4px] text-start', TYPE_EYEBROW_CLASS, TEXT_MUTED_CLASS)}>
            {t('aiAssist.fill.review')}
          </p>
          <div className={cn('max-h-56 divide-y overflow-y-auto rounded-md border px-3', BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS)}>
            {reviewRows.map((row) => (
              <div
                key={row.name}
                className="py-2"
              >
                <UiCheckboxChoice
                  size="sm"
                  checked={row.selected}
                  onChange={(selected) => {
                    setReviewRows((current) => current.map((item) => (
                      item.name === row.name ? { ...item, selected } : item
                    )));
                  }}
                >
                  <span className={cn('text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{row.label}</span>
                </UiCheckboxChoice>
                <div className="mt-1 space-y-0.5 ps-6 text-start text-xs break-words">
                  {row.currentValue ? (
                    <p className={cn('line-through', TEXT_MUTED_CLASS)}><bdi>{row.currentValue}</bdi></p>
                  ) : (
                    <p className={TEXT_MUTED_CLASS}>{t('aiAssist.fill.wasEmpty')}</p>
                  )}
                  <p className={TEXT_DEFAULT_CLASS}><bdi>{row.nextValue}</bdi></p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </ConfirmDialogShell>
  );
};

export type AiFormFillLauncherProps = {
  fields: EuaFieldMapEntry[];
  fillMode?: EuaFieldAssistFillMode;
  sectionId?: string;
  formId?: string;
  sectionTitle?: string;
  sectionDescription?: string;
  surface?: EuaAssistSurface;
  modelId?: string;
  disabled?: boolean;
  actionsEnabled?: boolean;
  enableVoice?: boolean;
  enableTtsConfirm?: boolean;
  label?: string;
  title?: string;
  onApply: (updates: EuaExtractedFieldValue[]) => void;
  className?: string;
};

export const AiFormFillLauncher: React.FC<AiFormFillLauncherProps> = ({
  fields,
  fillMode = 'extract',
  sectionId,
  formId,
  sectionTitle,
  sectionDescription,
  surface = 'admin',
  modelId,
  disabled = false,
  actionsEnabled = false,
  enableVoice = false,
  enableTtsConfirm = false,
  label,
  title,
  onApply,
  className,
}) => {
  const t = useOptionalCultureT();
  const [open, setOpen] = useState(false);
  const canLaunch = !disabled && actionsEnabled && Boolean(modelId) && fields.length > 0;

  return (
    <>
      <AppButton
        intent="utility"
        size="sm"
        className={className}
        disabled={!canLaunch}
        onClick={() => setOpen(true)}
      >
        {enableVoice ? <Mic className="h-3.5 w-3.5" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
        {label ?? t('aiAssist.fill.launchText')}
      </AppButton>

      <AiFormFillDialog
        open={open}
        fields={fields}
        fillMode={fillMode}
        sectionId={sectionId}
        formId={formId}
        sectionTitle={sectionTitle}
        sectionDescription={sectionDescription}
        surface={surface}
        modelId={modelId}
        disabled={disabled}
        actionsEnabled={actionsEnabled}
        enableVoice={enableVoice}
        enableTtsConfirm={enableTtsConfirm}
        title={title}
        onClose={() => setOpen(false)}
        onApply={onApply}
      />
    </>
  );
};

export const AiStructuredExtractDialog: React.FC<Omit<AiFormFillDialogProps, 'fillMode' | 'enableVoice' | 'enableTtsConfirm'>> = (props) => (
  <AiFormFillDialog {...props} fillMode="extract" />
);

export const AiStructuredExtractLauncher: React.FC<Omit<AiFormFillLauncherProps, 'fillMode' | 'enableVoice' | 'enableTtsConfirm' | 'label'> & { className?: string }> = (props) => (
  <AiFormFillLauncher {...props} fillMode="extract" />
);

export const AiVoiceFormFillLauncher: React.FC<Omit<AiFormFillLauncherProps, 'fillMode' | 'enableVoice' | 'label' | 'title'>> = (props) => {
  const t = useOptionalCultureT();
  return (
    <AiFormFillLauncher
      {...props}
      fillMode="narrative"
      enableVoice
      enableTtsConfirm
      label={t('aiAssist.fill.launchVoice')}
      title={t('aiAssist.fill.titleVoice')}
    />
  );
};

export const AiTextToFormLauncher: React.FC<Omit<AiFormFillLauncherProps, 'fillMode' | 'label' | 'title'>> = (props) => {
  const t = useOptionalCultureT();
  return (
    <AiFormFillLauncher
      {...props}
      fillMode="narrative"
      label={t('aiAssist.fill.launchDescription')}
    />
  );
};

export type AiStructuredExtractDialogProps = AiFormFillDialogProps;
export type AiStructuredExtractLauncherProps = AiFormFillLauncherProps;
