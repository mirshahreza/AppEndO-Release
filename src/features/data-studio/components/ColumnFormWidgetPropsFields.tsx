import React from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { ColumnFormWidget, ColumnFormWidgetProps } from '../../../shared/api/contracts/data-api';
import { COLUMN_CODE_LANGUAGE_OPTIONS } from '../../../shared/api/contracts/data-api';
import { FormField, UiInput, UiSelect } from '../../../shared/ui';

type ColumnFormWidgetPropsFieldsProps = {
  widget: ColumnFormWidget | '';
  value: ColumnFormWidgetProps;
  onChange: (next: ColumnFormWidgetProps) => void;
};

const ROW_CLASS = 'grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2';
const HALF_CLASS = 'min-w-0 w-full';
const FULL_CLASS = 'min-w-0 w-full sm:col-span-2';
const CONTROL_CLASS = 'block w-full min-w-0';

const parseOptionalNumber = (raw: string): number | undefined => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const NumberField: React.FC<{
  label: string;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
}> = ({ label, value, onChange }) => (
  <FormField label={label} className={HALF_CLASS}>
    <UiInput
      size="sm"
      type="number"
      aiAssist={false}
      className={CONTROL_CLASS}
      value={value === undefined ? '' : String(value)}
      onChange={(event) => onChange(parseOptionalNumber(event.target.value))}
      ariaLabel={label}
    />
  </FormField>
);

/** Extra widget props only — Placeholder lives on the Display Name row in the dialog. */
export const ColumnFormWidgetPropsFields: React.FC<ColumnFormWidgetPropsFieldsProps> = ({
  widget,
  value,
  onChange,
}) => {
  const t = useOptionalCultureT();
  if (!widget) {
    return null;
  }

  const patch = (partial: Partial<ColumnFormWidgetProps>) => {
    onChange({ ...value, ...partial });
  };

  if (widget === 'number' || widget === 'currency') {
    return (
      <div className={ROW_CLASS}>
        <NumberField
          label={t('dataStudio.widgetProps.min')}
          value={value.min}
          onChange={(min) => patch({ min })}
        />
        <NumberField
          label={t('dataStudio.widgetProps.max')}
          value={value.max}
          onChange={(max) => patch({ max })}
        />
        <NumberField
          label={t('dataStudio.widgetProps.step')}
          value={value.step}
          onChange={(step) => patch({ step })}
        />
        {widget === 'currency' ? (
          <FormField label={t('dataStudio.widgetProps.currency')} className={HALF_CLASS}>
            <UiInput
              size="sm"
              aiAssist={false}
              className={CONTROL_CLASS}
              value={value.currencyCode ?? ''}
              onChange={(event) => patch({ currencyCode: event.target.value })}
              placeholder="USD"
              autoDir={false}
              dir="ltr"
              ariaLabel={t('dataStudio.widgetProps.currency')}
            />
          </FormField>
        ) : (
          <div className={HALF_CLASS} aria-hidden="true" />
        )}
      </div>
    );
  }

  if (widget === 'code') {
    return (
      <div className={ROW_CLASS}>
        <FormField
          label={t('dataStudio.widgetProps.language')}
          className={HALF_CLASS}
        >
          <UiSelect
            size="sm"
            className={CONTROL_CLASS}
            value={value.language ?? 'plaintext'}
            onChange={(event) => patch({ language: event.target.value })}
            ariaLabel={t('dataStudio.widgetProps.language')}
          >
            {COLUMN_CODE_LANGUAGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </UiSelect>
        </FormField>
        <NumberField
          label={t('dataStudio.widgetProps.rows')}
          value={value.rows}
          onChange={(rows) => patch({ rows })}
        />
      </div>
    );
  }

  if (
    widget === 'text'
    || widget === 'password'
    || widget === 'email'
    || widget === 'url'
    || widget === 'phone'
  ) {
    return (
      <div className={ROW_CLASS}>
        <NumberField
          label={t('dataStudio.widgetProps.maxLength')}
          value={value.maxLength}
          onChange={(maxLength) => patch({ maxLength })}
        />
        <div className={HALF_CLASS} aria-hidden="true" />
      </div>
    );
  }

  if (
    widget === 'multiline'
    || widget === 'html'
    || widget === 'markdown'
    || widget === 'json'
  ) {
    return (
      <div className={ROW_CLASS}>
        <NumberField
          label={t('dataStudio.widgetProps.rows')}
          value={value.rows}
          onChange={(rows) => patch({ rows })}
        />
        {widget === 'multiline' ? (
          <NumberField
            label={t('dataStudio.widgetProps.maxLength')}
            value={value.maxLength}
            onChange={(maxLength) => patch({ maxLength })}
          />
        ) : (
          <div className={HALF_CLASS} aria-hidden="true" />
        )}
      </div>
    );
  }

  if (widget === 'select' || widget === 'dropdown' || widget === 'tags') {
    return (
      <div className={ROW_CLASS}>
        <FormField
          label={t('dataStudio.widgetProps.options')}
          hint={t('dataStudio.widgetProps.optionsHint')}
          className={widget === 'tags' ? HALF_CLASS : FULL_CLASS}
        >
          <UiInput
            size="sm"
            aiAssist={false}
            className={CONTROL_CLASS}
            value={value.optionsText ?? ''}
            onChange={(event) => patch({ optionsText: event.target.value })}
            placeholder="draft, published, archived"
            ariaLabel={t('dataStudio.widgetProps.options')}
          />
        </FormField>
        {widget === 'tags' ? (
          <NumberField
            label={t('dataStudio.widgetProps.maxTags')}
            value={value.maxTags}
            onChange={(maxTags) => patch({ maxTags })}
          />
        ) : null}
      </div>
    );
  }

  if (widget === 'image' || widget === 'file') {
    return (
      <div className={ROW_CLASS}>
        <FormField
          label={t('dataStudio.widgetProps.accept')}
          hint={t('dataStudio.widgetProps.acceptHint')}
          className={HALF_CLASS}
        >
          <UiInput
            size="sm"
            aiAssist={false}
            className={CONTROL_CLASS}
            value={value.accept ?? ''}
            onChange={(event) => patch({ accept: event.target.value })}
            placeholder={widget === 'image' ? 'image/*' : '.pdf,.docx'}
            autoDir={false}
            dir="ltr"
            ariaLabel={t('dataStudio.widgetProps.accept')}
          />
        </FormField>
        <NumberField
          label={t('dataStudio.widgetProps.maxSize')}
          value={value.maxSizeMb}
          onChange={(maxSizeMb) => patch({ maxSizeMb })}
        />
      </div>
    );
  }

  return null;
};
