import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Plus, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { IdeaTeamModel } from '../../../shared/api/contracts/idea-foundry/types';
import {
  AppButton,
  CreateEditModalShell,
  DIALOG_NESTED_BACKDROP_Z_CLASS,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { PickerSelectRow } from '../../../shared/ui/PickerSelectRow';
import { ideaToneChipClass, resolveIdeaModelProviderChrome } from '../ideaFoundryCatalog';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type IdeaTeamModelPickerDialogProps = {
  open: boolean;
  title?: string;
  multiple?: boolean;
  models: readonly IdeaTeamModel[];
  onClose: () => void;
  onPick: (models: IdeaTeamModel[]) => void;
};

export const IdeaTeamModelPickerDialog: React.FC<IdeaTeamModelPickerDialogProps> = ({
  open,
  title,
  multiple = true,
  models,
  onClose,
  onPick,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const dialogTitle = title ?? t('ideaFoundry.picker.addModels');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setSelectedIds(new Set());
  }, [open]);

  const sorted = useMemo(
    () => [...models].sort((left, right) => left.name.localeCompare(right.name)),
    [models],
  );

  if (!open) return null;

  const toggle = (id: string) => {
    if (!multiple) {
      const model = models.find((item) => item.id === id);
      if (model) onPick([model]);
      return;
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAdd = () => {
    const picked = sorted.filter((model) => selectedIds.has(model.id));
    if (picked.length === 0) return;
    onPick(picked);
  };

  return (
    <CreateEditModalShell
      size="lg"
      backdropClassName={DIALOG_NESTED_BACKDROP_Z_CLASS}
      ariaLabel={dialogTitle}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <Bot className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          <span className="truncate">{dialogTitle}</span>
        </span>
      )}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          {multiple ? (
            <AppButton intent="primary" size="sm" disabled={selectedIds.size === 0} onClick={handleAdd}>
              <Plus className="h-3.5 w-3.5" />
              {selectedIds.size > 0
                ? interpolateOperationsTemplate(t('ideaFoundry.picker.addCount'), { count: selectedIds.size.toLocaleString(locale) })
                : t('ideaFoundry.picker.add')}
            </AppButton>
          ) : null}
        </>
      )}
    >
      {sorted.length === 0 ? (
        <div className={cn('flex h-40 items-center justify-center text-sm', TEXT_MUTED_CLASS)}>
          {t(multiple ? 'ideaFoundry.picker.allModelsAdded' : 'ideaFoundry.picker.noLeadModels')}
        </div>
      ) : (
        <ul className={cn('max-h-[22rem] divide-y overflow-y-auto rounded-md border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS)}>
          {sorted.map((model) => {
            const selected = selectedIds.has(model.id);
            const chrome = resolveIdeaModelProviderChrome(model);
            const Icon = chrome.icon;
            const version = model.modelId?.trim() || null;
            return (
              <li key={model.id}>
                <PickerSelectRow
                  multiple={multiple}
                  selected={selected}
                  label={model.name}
                  onToggle={() => toggle(model.id)}
                  className="px-3"
                >
                  <span
                    className={cn(
                      'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                      ideaToneChipClass(chrome.tone),
                    )}
                    aria-hidden
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate text-sm font-semibold', TEXT_STRONG_CLASS)}><bdi>{model.name}</bdi></span>
                    <span className={cn('mt-0.5 block truncate text-xs', TEXT_MUTED_CLASS)}>
                      <bdi>{chrome.label}{version ? ` · ${version}` : ''}</bdi>
                    </span>
                  </span>
                </PickerSelectRow>
              </li>
            );
          })}
        </ul>
      )}
    </CreateEditModalShell>
  );
};
