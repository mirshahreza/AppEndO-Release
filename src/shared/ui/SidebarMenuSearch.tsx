import * as React from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { PAGE_GUIDE_EN } from '../../core/culture/translations/pageGuideEn';
import { pageGuideChromeProps } from './shell/pageGuide/pageGuideChrome';
import { UiInput } from './ai-field-assist/AiAssistInput';
import { NativeButton } from './NativeButton';
import {
  SIDEBAR_MENU_SEARCH_ADDON_CLASS,
  SIDEBAR_MENU_SEARCH_CLEAR_CLASS,
  SIDEBAR_MENU_SEARCH_HOST_CLASS,
  SIDEBAR_MENU_SEARCH_INPUT_CLASS,
} from './surfaceClasses';
import { useSearchInputFilterBehavior } from './useSearchInputFilterBehavior';

export type SidebarMenuSearchProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  debounceMs?: number;
};

export const SidebarMenuSearch: React.FC<SidebarMenuSearchProps> = ({
  value,
  onChange,
  placeholder = 'Search',
  ariaLabel = 'Search menu',
  className,
  debounceMs,
}) => {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const {
    draft,
    handleDraftChange,
    handleKeyDown: flushOnEnterKeyDown,
    handleFocus,
    handleBlur,
    clearDraft,
    focusInput,
  } = useSearchInputFilterBehavior({ value, onChange, debounceMs });

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && draft) {
      event.preventDefault();
      clearDraft();
      focusInput(hostRef.current);
      return;
    }
    flushOnEnterKeyDown(event);
  };

  return (
    <div
      ref={hostRef}
      className={cn(SIDEBAR_MENU_SEARCH_HOST_CLASS, className)}
      data-sidebar-menu-search=""
      {...pageGuideChromeProps((key) => PAGE_GUIDE_EN[key] ?? key, 'sidebarSearch', 83)}
    >
      <span className={SIDEBAR_MENU_SEARCH_ADDON_CLASS} aria-hidden>
        <Search className="h-3.5 w-3.5" />
      </span>
      <div className="flex min-h-0 min-w-0 flex-1 items-center [&>div]:contents">
        <UiInput
          aiAssist={false}
          nested
          size="xs"
          value={draft}
          onChange={(event) => handleDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder={placeholder}
          ariaLabel={ariaLabel}
          autoComplete="off"
          className={SIDEBAR_MENU_SEARCH_INPUT_CLASS}
        />
      </div>
      {draft ? (
        <NativeButton
          type="button"
          onClick={() => {
            clearDraft();
            focusInput(hostRef.current);
          }}
          className={SIDEBAR_MENU_SEARCH_CLEAR_CLASS}
          aria-label="Clear search menu"
        >
          <X className="h-3.5 w-3.5" />
        </NativeButton>
      ) : null}
    </div>
  );
};