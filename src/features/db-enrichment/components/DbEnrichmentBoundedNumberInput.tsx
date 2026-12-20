import React, { useEffect, useState } from 'react';
import { UiInput } from '../../../shared/ui';

const clampInt = (raw: string, min: number, max: number, fallback: number): number => {
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

type BoundedNumberInputProps = {
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
  ariaLabel: string;
  isDisabled?: boolean;
};

/** Edits freely and clamps to the bounds when the field loses focus, so typing is never fought. */
export const BoundedNumberInput: React.FC<BoundedNumberInputProps> = ({ value, min, max, onCommit, ariaLabel, isDisabled }) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const next = clampInt(text, min, max, value);
    setText(String(next));
    if (next !== value) onCommit(next);
  };
  return (
    <UiInput
      size="sm"
      aiAssist={false}
      type="number"
      min={min}
      max={max}
      value={text}
      isDisabled={isDisabled}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      ariaLabel={ariaLabel}
    />
  );
};
