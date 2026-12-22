import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Loader2, Search } from 'lucide-react';
import { useOptionalCulture } from '../../../../core/culture/CultureContext';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import type { AiProviderKind, AiRemoteModelSummary } from '../../../../shared/api/contracts/ai/types';
import { AppButton, CreateEditModalShell, UiInput } from '../../../../shared/ui';
import { DIALOG_NESTED_BACKDROP_Z_CLASS } from '../../../../shared/ui/surfaceClasses';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import { SETTINGS_CONTROL_CLASS, SettingsField } from '../form/SettingsFormPrimitives';
import { SettingsDialogCancelButton, SettingsDialogTitle, isolateText } from '../form/SettingsDialogParts';
import { buildAiModelPickerOptions } from './aiModelPickerOptions';

type AiModelPickerModalProps = {
  open: boolean;
  provider: AiProviderKind;
  selectedModelId?: string;
  remoteModels: AiRemoteModelSummary[];
  isLoading?: boolean;
  remoteListFailed?: boolean;
  onClose: () => void;
  onSelect: (modelId: string, remote?: AiRemoteModelSummary) => void;
};

export const AiModelPickerModal: React.FC<AiModelPickerModalProps> = ({
  open,
  provider,
  selectedModelId = '',
  remoteModels,
  isLoading = false,
  remoteListFailed = false,
  onClose,
  onSelect,
}) => {
  const t = useSettingsFormT();
  const locale = useOptionalCulture()?.locale;
  const [search, setSearch] = useState('');
  const [customModelId, setCustomModelId] = useState('');

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setCustomModelId('');
  }, [open, provider]);

  const options = useMemo(
    () => buildAiModelPickerOptions(provider, remoteModels, {
      contextWindow: (tokens) => t('settings.ai.modelPicker.contextWindow', { count: tokens.toLocaleString(locale) }),
      pricing: (value) => t('settings.ai.modelPicker.pricing', { value: isolateText(value) }),
    }),
    [locale, provider, remoteModels, t],
  );

  const filteredOptions = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) => (
      option.id.toLowerCase().includes(needle)
      || option.title.toLowerCase().includes(needle)
      || option.subtitle.toLowerCase().includes(needle)
      || option.metaLines.some((line) => line.toLowerCase().includes(needle))
    ));
  }, [options, search]);

  if (!open) {
    return null;
  }

  const handlePick = (modelId: string, remote?: AiRemoteModelSummary) => {
    const trimmed = modelId.trim();
    if (!trimmed) return;
    onSelect(trimmed, remote);
    onClose();
  };

  return (
    <CreateEditModalShell
      size="lg"
      title={(
        <SettingsDialogTitle icon={<Layers className="h-4 w-4 text-violet-600" />}>
          {t('settings.ai.modelPicker.title')}
        </SettingsDialogTitle>
      )}
      ariaLabel={t('settings.ai.modelPicker.title')}
      backdropClassName={DIALOG_NESTED_BACKDROP_Z_CLASS}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={<SettingsDialogCancelButton onClick={onClose} />}
    >
      <div className="flex flex-col gap-4">
        {remoteListFailed ? (
          <p role="alert" className="text-xs text-amber-700">{t('settings.ai.modelPicker.listUnavailable')}</p>
        ) : null}

        <SettingsField label={t('settings.ai.modelPicker.search')}>
          <UiInput
            size="sm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('settings.ai.modelPicker.searchPlaceholder')}
            ariaLabel={t('settings.ai.modelPicker.search')}
            startContent={<Search className={cn('h-4 w-4', TEXT_SUBTLE_CLASS)} aria-hidden />}
            className={SETTINGS_CONTROL_CLASS}
          />
        </SettingsField>

        <div className={cn('max-h-[min(48vh,400px)] overflow-auto border-y', BORDER_DEFAULT_CLASS)}>
          {isLoading ? (
            <div role="status" className={cn('flex items-center justify-center gap-2 px-4 py-10 text-sm', TEXT_MUTED_CLASS)}>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              {t('settings.ai.modelPicker.loading')}
            </div>
          ) : filteredOptions.length === 0 ? (
            <div className={cn('px-4 py-10 text-center text-sm', TEXT_MUTED_CLASS)}>{t('settings.ai.modelPicker.empty')}</div>
          ) : (
            <ul className={cn('divide-y', DIVIDE_SUBTLE_CLASS)}>
              {filteredOptions.map((option) => {
                const isSelected = option.id === selectedModelId.trim();
                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handlePick(option.id, option.remote)}
                      className={cn(
                        'flex w-full items-start gap-3 px-3 py-2.5 text-start transition-colors hover:bg-primary-50/50',
                        isSelected && 'bg-indigo-50/60',
                      )}
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                        {isSelected ? (
                          <Check className="h-4 w-4 text-indigo-600" aria-hidden />
                        ) : (
                          <span className="h-4 w-4" aria-hidden />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate text-sm font-semibold', TEXT_STRONG_CLASS)}><bdi>{option.title}</bdi></span>
                        <span className={cn('mt-0.5 block truncate font-mono text-xs', TEXT_MUTED_CLASS)}><bdi>{option.subtitle}</bdi></span>
                        {option.metaLines.length > 0 ? (
                          <span className="mt-1 block space-y-0.5">
                            {option.metaLines.map((line) => (
                              <span key={line} className={cn('block text-xs leading-snug', TEXT_SECONDARY_CLASS)}>
                                <bdi>{line}</bdi>
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <SettingsField label={t('settings.ai.modelPicker.customId')} hint={t('settings.ai.modelPicker.customIdHint')}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <UiInput
              dir="ltr"
              size="sm"
              autoDir={false}
              value={customModelId}
              onChange={(event) => setCustomModelId(event.target.value)}
              placeholder="gpt-4.1-mini"
              ariaLabel={t('settings.ai.modelPicker.customId')}
              className={cn(SETTINGS_CONTROL_CLASS, 'font-mono sm:flex-1')}
            />
            <AppButton
              intent="primary"
              size="sm"
              className="shrink-0"
              disabled={!customModelId.trim()}
              onClick={() => handlePick(customModelId)}
            >
              <Check className="h-3.5 w-3.5" />
              {t('settings.ai.modelPicker.useId')}
            </AppButton>
          </div>
        </SettingsField>
      </div>
    </CreateEditModalShell>
  );
};