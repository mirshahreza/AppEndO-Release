import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';

import type { AiProviderKind, AiRemoteModelSummary } from '../../../../shared/api/contracts/ai/types';
import { AppButton, CreateEditModalShell, UiInput } from '../../../../shared/ui';
import { DIALOG_NESTED_BACKDROP_Z_CLASS } from '../../../../shared/ui/surfaceClasses';
import { cn } from '../../../../lib/utils';
import { SETTINGS_CONTROL_CLASS } from '../form/SettingsFormPrimitives';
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
  const [search, setSearch] = useState('');
  const [customModelId, setCustomModelId] = useState('');

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setCustomModelId('');
  }, [open, provider]);

  const options = useMemo(
    () => buildAiModelPickerOptions(provider, remoteModels),
    [provider, remoteModels],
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

  const emptyMessage = remoteListFailed
    ? 'Could not load models from the provider. Use catalog entries below or enter a custom model id.'
    : 'No models match your search.';

  return (
    <CreateEditModalShell
      size="lg"
      title="Choose model"
      backdropClassName={DIALOG_NESTED_BACKDROP_Z_CLASS}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          Cancel
        </AppButton>
      )}
    >
      <div className="flex flex-col gap-4">
        {remoteListFailed ? (
          <p className="text-xs text-amber-700">
            Provider model list unavailable — showing built-in catalog entries. You can still pick a custom id below.
          </p>
        ) : null}

        <div className="flex flex-col gap-[2px]">
          <label className="ps-[4px] text-sm text-slate-600">Search</label>
          <UiInput
            size="sm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or model id…"
            ariaLabel="Search models"
            startContent={<Search className="h-4 w-4 text-slate-400" />}
            className={SETTINGS_CONTROL_CLASS}
          />
        </div>

        <div className="max-h-[min(48vh,400px)] overflow-auto rounded-lg border border-slate-200">
          {isLoading ? (
            <div className="px-4 py-10 text-center text-sm text-slate-500">Loading models…</div>
          ) : filteredOptions.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-500">{emptyMessage}</div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredOptions.map((option) => {
                const isSelected = option.id === selectedModelId.trim();
                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      onClick={() => handlePick(option.id, option.remote)}
                      className={cn(
                        'flex w-full items-start gap-3 px-3 py-2.5 text-start transition-colors hover:bg-slate-50',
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
                        <span className="block truncate text-sm font-semibold text-slate-800">{option.title}</span>
                        <span className="mt-0.5 block truncate font-mono text-xs text-slate-500">{option.subtitle}</span>
                        {option.metaLines.length > 0 ? (
                          <span className="mt-1 block space-y-0.5">
                            {option.metaLines.map((line) => (
                              <span key={line} className="block text-xs leading-snug text-slate-600">
                                {line}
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

        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/80 p-3">
          <p className="ps-[4px] text-xs font-semibold text-slate-700">Custom model id</p>
          <p className="mt-1 ps-[4px] text-xs text-slate-500">
            Use when the model is not listed (deployment name, preview id, or provider-specific slug).
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start">
            <UiInput
              size="sm"
              autoDir={false}
              value={customModelId}
              onChange={(event) => setCustomModelId(event.target.value)}
              placeholder="e.g. gpt-4.1-mini"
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
              Use id
            </AppButton>
          </div>
        </div>
      </div>
    </CreateEditModalShell>
  );
};