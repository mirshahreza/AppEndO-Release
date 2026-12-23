import * as React from 'react';
import { X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { useCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import { UiInput } from './ai-field-assist/AiAssistInput';
import { NativeButton } from './NativeButton';
import { TOOLBAR_SEARCH_INPUT_HOST_CLASS } from './surfaceClasses';
import { PAGE_GUIDE_EN } from '../../core/culture/translations/pageGuideEn';
import { pageGuideLocalProps } from './shell/pageGuide/pageGuideChrome';
import { DEFAULT_LIST_SEARCH_DEBOUNCE_MS } from '../lib/useDebouncedValue';
import { useSearchInputFilterBehavior } from './useSearchInputFilterBehavior';

export const TOOLBAR_SEARCH_INPUT_CLASS =
  'font-medium text-slate-800 placeholder:text-slate-500';

export type ToolbarSearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoComplete?: string;
  className?: string;
  inputClassName?: string;
  showClear?: boolean;
  disabled?: boolean;
  debounceMs?: number;
  minFilterLength?: number;
};

export const ToolbarSearchInput: React.FC<ToolbarSearchInputProps> = React.memo(({
  value,
  onChange,
  placeholder,
  ariaLabel,
  autoComplete = 'off',
  className,
  inputClassName,
  showClear = true,
  disabled = false,
  debounceMs = DEFAULT_LIST_SEARCH_DEBOUNCE_MS,
  minFilterLength = 0,
}) => {
  const t = useCultureT();
  const hostRef = React.useRef<HTMLDivElement>(null);
  const resolvedPlaceholder = placeholder ?? t('grid.searchEllipsis');
  const resolvedAriaLabel = ariaLabel ?? t('grid.search');
  const {
    draft,
    handleDraftChange,
    handleKeyDown,
    handleFocus,
    handleBlur,
    clearDraft,
    focusInput,
  } = useSearchInputFilterBehavior({ value, onChange, debounceMs, minFilterLength });

  const clearVisible = showClear && Boolean(draft) && !disabled;

  return (
    <div
      ref={hostRef}
      className={cn(TOOLBAR_SEARCH_INPUT_HOST_CLASS, className)}
      {...pageGuideLocalProps(
        PAGE_GUIDE_EN['pageGuide.chrome.search.title'],
        PAGE_GUIDE_EN['pageGuide.chrome.search.hint'],
        20,
      )}
    >
      <UiInput
        aiAssist={false}
        size="sm"
        placeholder={resolvedPlaceholder}
        ariaLabel={resolvedAriaLabel}
        value={draft}
        onChange={(event) => handleDraftChange(event.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
        autoComplete={autoComplete}
        disabled={disabled}
        endContent={showClear && !disabled ? (
          <NativeButton
            type="button"
            onClick={() => {
              clearDraft();
              focusInput(hostRef.current);
            }}
            tabIndex={clearVisible ? 0 : -1}
            className={cn(
              'flex h-5 w-5 cursor-pointer items-center justify-center border-none bg-transparent p-0 text-indigo-700 outline-none transition-colors hover:text-cyan-700',
              !clearVisible && 'pointer-events-none invisible',
            )}
            aria-label={t('sharedUi.search.clearNamed').replace('{name}', resolvedAriaLabel.toLowerCase())}
            aria-hidden={!clearVisible}
          >
            <X className="h-3 w-3" />
          </NativeButton>
        ) : undefined}
        // The slot stays mounted (toggling it remounts the input and loses its blur);
        // with nothing to clear, its divider is hidden so no empty box shows.
        endContentClassName={cn('px-1.5', !clearVisible && 'border-s-transparent')}
        className={cn(TOOLBAR_SEARCH_INPUT_CLASS, inputClassName)}
      />
    </div>
  );
});

ToolbarSearchInput.displayName = 'ToolbarSearchInput';