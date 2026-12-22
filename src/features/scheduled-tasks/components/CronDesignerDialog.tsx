import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, X } from 'lucide-react';
import { AppButton } from '../../../shared/ui/AppButton';
import { CreateEditModalShell } from '../../../shared/ui/CreateEditModalShell';
import { FormField, UiInput, UiSelect } from '../../../shared/ui';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { getCronPresetOptions, getCronWeekdayOptions } from '../../../shared/operations/operationsI18n';
import {
  buildCronExpression,
  type CronDesignerState,
  inferCronDesignerState,
} from '../../../shared/lib/cronBuilder';
import { cn } from '../../../lib/utils';
import {
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type CronDesignerDialogProps = {
  open: boolean;
  value: string;
  onClose: () => void;
  onApply: (cron: string) => void;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const toNumberInput = (value: string, fallback: number, min: number, max: number) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return clamp(Math.floor(parsed), min, max);
};

export const CronDesignerDialog: React.FC<CronDesignerDialogProps> = ({
  open,
  value,
  onClose,
  onApply,
}) => {
  const t = useOptionalCultureT();
  const [state, setState] = useState<CronDesignerState>(() => inferCronDesignerState(value));
  const presetOptions = useMemo(() => getCronPresetOptions(t), [t]);
  const weekdayOptions = useMemo(() => getCronWeekdayOptions(t), [t]);

  useEffect(() => {
    if (!open) return;
    setState(inferCronDesignerState(value));
  }, [open, value]);

  const previewExpression = useMemo(() => buildCronExpression(state), [state]);

  if (!open) return null;

  const updateState = (patch: Partial<CronDesignerState>) => {
    setState((current) => ({ ...current, ...patch }));
  };

  const handleApply = () => {
    onApply(previewExpression);
    onClose();
  };

  const showTimeFields = state.preset === 'daily' || state.preset === 'weekly' || state.preset === 'monthly';
  const showWeekdayField = state.preset === 'weekly';
  const showDayOfMonthField = state.preset === 'monthly';
  const showCustomField = state.preset === 'custom';

  return (
    <CreateEditModalShell
      size="lg"
      ariaLabel={t(operationsKey('scheduler.cronDesignerTitle'))}
      title={(
        <span className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          {t(operationsKey('scheduler.cronDesignerTitle'))}
        </span>
      )}
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" onClick={handleApply}>
            <Check className="h-3.5 w-3.5" />
            {t(operationsKey('common.apply'))}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <FormField label={t(operationsKey('scheduler.schedulePreset'))}>
          <UiSelect
            ariaLabel={t(operationsKey('scheduler.schedulePreset'))}
            value={state.preset}
            onChange={(event) => updateState({ preset: event.target.value as CronDesignerState['preset'] })}
          >
            {presetOptions.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </UiSelect>
        </FormField>

        {showTimeFields ? (
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t(operationsKey('scheduler.hour'))}>
              <UiInput
                ariaLabel={t(operationsKey('scheduler.hour'))}
                type="number"
                value={state.hour}
                onChange={(event) => updateState({ hour: toNumberInput(event.target.value, state.hour, 0, 23) })}
              />
            </FormField>
            <FormField label={t(operationsKey('scheduler.minute'))}>
              <UiInput
                ariaLabel={t(operationsKey('scheduler.minute'))}
                type="number"
                value={state.minute}
                onChange={(event) => updateState({ minute: toNumberInput(event.target.value, state.minute, 0, 59) })}
              />
            </FormField>
          </div>
        ) : null}

        {showWeekdayField ? (
          <FormField label={t(operationsKey('scheduler.dayOfWeek'))}>
            <UiSelect
              ariaLabel={t(operationsKey('scheduler.dayOfWeek'))}
              value={String(state.weekday)}
              onChange={(event) => updateState({ weekday: Number(event.target.value) })}
            >
              {weekdayOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </UiSelect>
          </FormField>
        ) : null}

        {showDayOfMonthField ? (
          <FormField label={t(operationsKey('scheduler.dayOfMonth'))}>
            <UiInput
              ariaLabel={t(operationsKey('scheduler.dayOfMonth'))}
              type="number"
              value={state.dayOfMonth}
              onChange={(event) => updateState({ dayOfMonth: toNumberInput(event.target.value, state.dayOfMonth, 1, 31) })}
            />
          </FormField>
        ) : null}

        {showCustomField ? (
          <FormField label={t(operationsKey('scheduler.customExpression'))}>
            <div>
            <UiInput
              ariaLabel={t(operationsKey('scheduler.customExpression'))}
              className="font-mono"
              dir="ltr"
              value={state.customExpression}
              onChange={(event) => updateState({ customExpression: event.target.value })}
              placeholder="* * * * *"
            />
            <p className={cn('ps-[4px] text-xs', TEXT_MUTED_CLASS)}>{t(operationsKey('scheduler.cronFieldHint'))}</p>
            </div>
          </FormField>
        ) : null}

        <div>
          <p className={cn('mb-1 text-xs', TEXT_MUTED_CLASS)}>{t(operationsKey('common.preview'))}</p>
          <p className={cn('font-mono text-sm', TEXT_STRONG_CLASS)}><bdi dir="ltr">{previewExpression}</bdi></p>
        </div>
      </div>
    </CreateEditModalShell>
  );
};
