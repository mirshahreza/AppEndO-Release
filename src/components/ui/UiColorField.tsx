import React from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { UiInputCore } from '../../shared/ui/HeroFieldControls';
import { COLOR_PICKER_DEFAULT_HEX } from '../../shared/ui/surfaceClasses';
import { normalizeHexColor } from '../../shared/lib/uiColorUtils';

type UiColorFieldProps = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  isInvalid?: boolean;
  /** Show a tiny clear control when a color is set (empty = inherit / none). */
  clearable?: boolean;
};

const toPickerColor = (raw: string): string => (
  normalizeHexColor(raw) ?? COLOR_PICKER_DEFAULT_HEX
);

export const UiColorField: React.FC<UiColorFieldProps> = ({
  value,
  onChange,
  className,
  placeholder = '#RRGGBB',
  ariaLabel,
  disabled = false,
  isInvalid = false,
  clearable = false,
}) => {
  const t = useOptionalCultureT();
  const normalized = normalizeHexColor(value);
  const hasValue = Boolean(normalized);
  const pickerColor = toPickerColor(value);

  const clearControl = clearable && hasValue && !disabled ? (
    <button
      type="button"
      tabIndex={-1}
      aria-label={t('sharedUi.colorField.remove')}
      title={t('sharedUi.colorField.remove')}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 transition-colors hover:text-rose-600"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onChange('');
      }}
    >
      <X className="h-3 w-3" aria-hidden="true" />
    </button>
  ) : null;

  return (
    <div className={cn('relative', className)}>
      <UiInputCore
        dir="ltr"
        type="text"
        size="sm"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        isInvalid={isInvalid}
        onChange={(e) => onChange(e.target.value)}
        ariaLabel={ariaLabel ?? t('sharedUi.colorField.value')}
        startContent={(
          <label
            className={cn(
              'relative flex size-5 items-center justify-center',
              disabled ? 'cursor-not-allowed' : 'cursor-pointer',
            )}
            title={t(hasValue ? 'sharedUi.colorField.pick' : 'sharedUi.colorField.none')}
          >
            <span
              className={cn(
                'size-5 rounded-full border',
                hasValue ? 'border-sky-200' : 'border-dashed border-slate-300 bg-slate-50',
              )}
              style={hasValue ? { backgroundColor: normalized! } : undefined}
            />
            <input
              type="color"
              tabIndex={-1}
              value={pickerColor}
              disabled={disabled}
              onChange={(e) => onChange(e.target.value.toUpperCase())}
              className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
              aria-label={t('sharedUi.colorField.pick')}
            />
          </label>
        )}
        startContentClassName="border-e-0 px-1.5"
        endContent={clearControl}
        endContentClassName="border-s-0 px-0.5"
        className="font-semibold text-slate-800"
      />
    </div>
  );
};
