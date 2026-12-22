import React from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type {
  EdgeAssociationHistory,
  EdgeColumnHistory,
  EdgeModelHistory,
} from '../../../shared/api/contracts/record-events';
import {
  FormField,
  FormSection,
  UiCheckbox,
  UiInput,
} from '../../../shared/ui';

export type ColumnHistoryForm = {
  track: boolean;
  redact: boolean;
};

export type AssociationHistoryForm = {
  trackAssignRemove: boolean;
};

export type ModelHistoryForm = {
  enabled: boolean;
  lifecycleField: string;
  legalHold: boolean;
};

export const emptyColumnHistoryForm = (): ColumnHistoryForm => ({
  track: false,
  redact: false,
});

export const emptyAssociationHistoryForm = (): AssociationHistoryForm => ({
  trackAssignRemove: false,
});

export const emptyModelHistoryForm = (): ModelHistoryForm => ({
  enabled: false,
  lifecycleField: '',
  legalHold: false,
});

export const columnHistoryFromMeta = (history?: EdgeColumnHistory): ColumnHistoryForm => ({
  ...emptyColumnHistoryForm(),
  track: Boolean(history?.track),
  redact: Boolean(history?.redact),
});

export const associationHistoryFromMeta = (history?: EdgeAssociationHistory): AssociationHistoryForm => ({
  ...emptyAssociationHistoryForm(),
  trackAssignRemove: Boolean(history?.trackAssignRemove),
});

export const modelHistoryFromMeta = (history?: EdgeModelHistory | null): ModelHistoryForm => ({
  enabled: Boolean(history?.enabled),
  lifecycleField: history?.lifecycleField ?? '',
  legalHold: Boolean(history?.legalHold),
});

export const pruneColumnHistory = (form: ColumnHistoryForm): EdgeColumnHistory | undefined => {
  if (!form.track && !form.redact) {
    return undefined;
  }
  return {
    track: form.track,
    ...(form.redact ? { redact: true } : {}),
  };
};

export const pruneAssociationHistory = (form: AssociationHistoryForm): EdgeAssociationHistory | undefined => {
  if (!form.trackAssignRemove) {
    return undefined;
  }
  return {
    trackAssignRemove: form.trackAssignRemove,
  };
};

export const pruneModelHistory = (form: ModelHistoryForm): EdgeModelHistory | undefined => {
  if (!form.enabled && !form.lifecycleField.trim() && !form.legalHold) {
    return undefined;
  }
  return {
    enabled: form.enabled,
    ...(form.lifecycleField.trim() ? { lifecycleField: form.lifecycleField.trim() } : {}),
    ...(form.legalHold ? { legalHold: true } : {}),
  };
};

export const ColumnHistoryFields: React.FC<{
  value: ColumnHistoryForm;
  onChange: (next: ColumnHistoryForm) => void;
  isLifecycle?: boolean;
}> = ({ value, onChange, isLifecycle }) => {
  const t = useOptionalCultureT();
  return (
    <FormSection
      title={t('dataStudio.modelHistory.title')}
      divided
      hint={t(isLifecycle ? 'dataStudio.columnHistory.trackedHint' : 'dataStudio.columnHistory.hint')}
    >
      <div className="flex min-w-0 flex-col gap-3">
        <UiCheckbox
          size="sm"
          checked={value.track || Boolean(isLifecycle)}
          disabled={isLifecycle}
          onChange={(event) => onChange({ ...value, track: event.target.checked })}
        >
          {t(isLifecycle ? 'dataStudio.columnHistory.trackLifecycle' : 'dataStudio.columnHistory.track')}
        </UiCheckbox>
        <UiCheckbox
          size="sm"
          checked={value.redact}
          onChange={(event) => onChange({ ...value, redact: event.target.checked })}
        >
          {t('dataStudio.columnHistory.redact')}
        </UiCheckbox>
      </div>
    </FormSection>
  );
};

export const AssociationHistoryFields: React.FC<{
  value: AssociationHistoryForm;
  onChange: (next: AssociationHistoryForm) => void;
}> = ({ value, onChange }) => {
  const t = useOptionalCultureT();
  return (
    <FormSection
      title={t('dataStudio.modelHistory.title')}
      divided
      hint={t('dataStudio.relationHistory.hint')}
    >
      <UiCheckbox
        size="sm"
        checked={value.trackAssignRemove}
        onChange={(event) => onChange({ ...value, trackAssignRemove: event.target.checked })}
      >
        {t('dataStudio.relationHistory.track')}
      </UiCheckbox>
    </FormSection>
  );
};

export const ModelHistoryFields: React.FC<{
  value: ModelHistoryForm;
  onChange: (next: ModelHistoryForm) => void;
}> = ({ value, onChange }) => {
  const t = useOptionalCultureT();

  return (
    <div className="flex flex-col gap-3">
      <FormField label={t('dataStudio.modelHistory.title')} className="w-full min-w-0">
        <UiCheckbox
          size="sm"
          checked={value.enabled}
          onChange={(event) => onChange({ ...value, enabled: event.target.checked })}
        >
          {t('dataStudio.modelHistory.enable')}
        </UiCheckbox>
      </FormField>
      <FormField
        label={t('dataStudio.modelHistory.lifecycle')}
        hint={t('dataStudio.modelHistory.lifecycleHint')}
        className="w-full min-w-0"
      >
        <UiInput
          size="sm"
          aiAssist={false}
          autoDir={false}
          dir="ltr"
          className="block w-full min-w-0"
          value={value.lifecycleField}
          onChange={(event) => onChange({ ...value, lifecycleField: event.target.value })}
          ariaLabel={t('dataStudio.modelHistory.lifecycle')}
          placeholder="status_id"
        />
      </FormField>
      <FormField label={t('dataStudio.modelHistory.legalHold')} className="w-full min-w-0">
        <UiCheckbox
          size="sm"
          checked={value.legalHold}
          onChange={(event) => onChange({ ...value, legalHold: event.target.checked })}
        >
          {t('dataStudio.modelHistory.legalHoldText')}
        </UiCheckbox>
      </FormField>
    </div>
  );
};
