import React, { useEffect, useState } from 'react';
import type { DbEnrichmentRunLimits } from '../../../shared/api/contracts/db-enrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import { FormField, UiInput } from '../../../shared/ui';

type OptionalNumberInputProps = {
  value: number | null;
  min: number;
  /** Whole numbers only (tokens) or decimals (cost, minutes). */
  integer?: boolean;
  onCommit: (value: number | null) => void;
  ariaLabel: string;
  placeholder: string;
  isDisabled?: boolean;
};

/** A number that may be empty (no limit); edits freely and settles when the field loses focus. */
export const OptionalNumberInput: React.FC<OptionalNumberInputProps> = ({
  value, min, integer, onCommit, ariaLabel, placeholder, isDisabled,
}) => {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => setText(value === null ? '' : String(value)), [value]);
  const commit = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      if (value !== null) onCommit(null);
      return;
    }
    const parsed = integer ? Number.parseInt(trimmed, 10) : Number.parseFloat(trimmed);
    if (!Number.isFinite(parsed)) {
      setText(value === null ? '' : String(value));
      return;
    }
    const next = Math.max(min, parsed);
    setText(String(next));
    if (next !== value) onCommit(next);
  };
  return (
    <UiInput
      size="sm"
      aiAssist={false}
      type="number"
      min={min}
      step={integer ? 1 : 'any'}
      value={text}
      placeholder={placeholder}
      isDisabled={isDisabled}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      ariaLabel={ariaLabel}
    />
  );
};

type DbEnrichmentLimitFieldsProps = {
  limits: DbEnrichmentRunLimits;
  onChange: (limits: DbEnrichmentRunLimits) => void;
  /** Currency of the models' prices, shown with the cost limit. */
  currency?: string;
  isDisabled?: boolean;
  className?: string;
};

/** #112 Phase 2 — token, cost and time limits of a run; reaching one pauses it. Empty = no limit. */
export const DbEnrichmentLimitFields: React.FC<DbEnrichmentLimitFieldsProps> = ({
  limits, onChange, currency, isDisabled, className,
}) => {
  const t = useCultureT();
  const noLimit = t('dbEnrichment.limits.none');
  return (
    <div className={className ?? 'grid grid-cols-1 gap-3 sm:grid-cols-3'}>
      <FormField label={t('dbEnrichment.limits.maxTokens')} reserveHintSlot={false}>
        <OptionalNumberInput
          integer
          min={1}
          value={limits.maxTokens}
          placeholder={noLimit}
          isDisabled={isDisabled}
          onCommit={(value) => onChange({ ...limits, maxTokens: value })}
          ariaLabel={t('dbEnrichment.limits.maxTokens')}
        />
      </FormField>
      <FormField
        label={currency ? `${t('dbEnrichment.limits.maxCost')} (${currency})` : t('dbEnrichment.limits.maxCost')}
        reserveHintSlot={false}
      >
        <OptionalNumberInput
          min={0}
          value={limits.maxCost}
          placeholder={noLimit}
          isDisabled={isDisabled}
          onCommit={(value) => onChange({ ...limits, maxCost: value })}
          ariaLabel={t('dbEnrichment.limits.maxCost')}
        />
      </FormField>
      <FormField label={t('dbEnrichment.limits.maxMinutes')} reserveHintSlot={false}>
        <OptionalNumberInput
          min={1}
          value={limits.maxMinutes}
          placeholder={noLimit}
          isDisabled={isDisabled}
          onCommit={(value) => onChange({ ...limits, maxMinutes: value })}
          ariaLabel={t('dbEnrichment.limits.maxMinutes')}
        />
      </FormField>
    </div>
  );
};
