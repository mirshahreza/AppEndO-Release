import * as React from 'react';
import { Search, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import { PAGE_GUIDE_EN } from '../../core/culture/translations/pageGuideEn';
import { pageGuideLocalProps } from './shell/pageGuide/pageGuideChrome';
import { UiInput } from './ai-field-assist/AiAssistInput';
import {
  APP_SEARCH_BOX_BAR_CLASS,
  APP_SEARCH_BOX_CLEAR_BUTTON_CLASS,
  APP_SEARCH_BOX_ICON_CLASS,
  APP_SEARCH_BOX_INPUT_CLASS,
} from './surfaceClasses';
import { DEFAULT_LIST_SEARCH_DEBOUNCE_MS } from '../lib/useDebouncedValue';
import { useSearchInputFilterBehavior } from './useSearchInputFilterBehavior';

export type AppSearchBoxProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoComplete?: string;
  className?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  disabled?: boolean;
  showClear?: boolean;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  debounceMs?: number;
  minFilterLength?: number;
};

export const AppSearchBox: React.FC<AppSearchBoxProps> = ({
  value,
  onChange,
  placeholder = '…',
  ariaLabel = 'Search',
  autoComplete = 'off',
  className,
  leading,
  trailing,
  disabled = false,
  showClear = true,
  onKeyDown,
  debounceMs = DEFAULT_LIST_SEARCH_DEBOUNCE_MS,
  minFilterLength = 0,
}) => {
  const t = useOptionalCultureT();
  const hostRef = React.useRef<HTMLDivElement>(null);
  const {
    draft,
    handleDraftChange,
    handleKeyDown: flushOnEnterKeyDown,
    handleFocus,
    handleBlur,
    clearDraft,
    focusInput,
  } = useSearchInputFilterBehavior({ value, onChange, debounceMs, minFilterLength });

  const handleKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (event) => {
    flushOnEnterKeyDown(event);
    onKeyDown?.(event);
  };

  return (
    <div
      ref={hostRef}
      className={cn(APP_SEARCH_BOX_BAR_CLASS, className)}
      data-studio-chrome-search=""
      {...pageGuideLocalProps(
        PAGE_GUIDE_EN['pageGuide.chrome.search.title'],
        PAGE_GUIDE_EN['pageGuide.chrome.search.hint'],
        22,
      )}
    >
      {leading}
      <Search className={APP_SEARCH_BOX_ICON_CLASS} aria-hidden />
      <div className="relative min-w-0 flex-1">
        <UiInput
          aiAssist={false}
          value={draft}
          onChange={(event) => handleDraftChange(event.target.value)}
          placeholder={placeholder}
          ariaLabel={ariaLabel}
          autoComplete={autoComplete}
          disabled={disabled}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className={cn(
            'app-search-box-input appearance-none',
            APP_SEARCH_BOX_INPUT_CLASS,
            '!bg-transparent hover:!bg-transparent data-[hover=true]:!bg-transparent',
          )}
        />
        {showClear && !disabled ? (
          <button
            type="button"
            onClick={() => {
              clearDraft();
              focusInput(hostRef.current);
            }}
            className={cn(APP_SEARCH_BOX_CLEAR_BUTTON_CLASS, 'end-0', !draft && 'pointer-events-none invisible')}
            aria-label={t('sharedUi.search.clearNamed').replace('{name}', ariaLabel)}
            aria-hidden={!draft}
            tabIndex={draft ? 0 : -1}
          >
            <X className="h-3 w-3" />
          </button>
        ) : null}
      </div>
      {trailing}
    </div>
  );
};