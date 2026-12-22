import React, { useEffect, useMemo, useState } from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import { AppButton } from './AppButton';
import { AppDialogShell } from './dialog/AppDialogShell';
import { AppSearchBox } from './AppSearchBox';
import { NativeButton } from './NativeButton';
import { TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from './neutralTones';
import { UiKbd } from './UiKbd';

export type UiCommandPaletteItem = {
  id: string;
  label: string;
  hint?: string;
};

export type UiCommandPaletteProps = {
  items: readonly UiCommandPaletteItem[];
  placeholder?: string;
  triggerLabel?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onAction?: (id: string) => void;
  contained?: boolean;
  className?: string;
};

/** Quick command search overlay — trigger button plus Ctrl+K. */
export const UiCommandPalette: React.FC<UiCommandPaletteProps> = ({
  items,
  placeholder: placeholderProp,
  triggerLabel: triggerLabelProp,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  onAction,
  contained = true,
  className,
}) => {
  const t = useOptionalCultureT();
  const placeholder = placeholderProp ?? t('commandPalette.searchPlaceholder');
  const triggerLabel = triggerLabelProp ?? t('commandPalette.open');
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const [query, setQuery] = useState('');
  const open = openProp ?? uncontrolledOpen;
  const openRef = React.useRef(open);
  openRef.current = open;

  const setOpen = (next: boolean) => {
    if (openProp === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
    if (!next) {
      setQuery('');
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(!openRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return items;
    }
    return items.filter((item) => (
      item.label.toLowerCase().includes(needle)
      || (item.hint ?? '').toLowerCase().includes(needle)
    ));
  }, [items, query]);

  return (
    <div className={cn('inline-flex items-center gap-2', className)}>
      <AppButton
        type="button"
        intent="secondary"
        size="sm"
        onClick={() => setOpen(true)}
      >
        {triggerLabel}
      </AppButton>
      <UiKbd keys={['Ctrl', 'K']} />
      <AppDialogShell
        open={open}
        contained={contained}
        size="lg"
        ariaLabel={t('commandPalette.title')}
        onClose={() => setOpen(false)}
        shellClassName="w-full max-w-lg p-3"
      >
        <div className="flex flex-col gap-2">
          <AppSearchBox
            value={query}
            onChange={setQuery}
            placeholder={placeholder}
            ariaLabel={t('commandPalette.search')}
            autoComplete="off"
          />
          <ul className="max-h-64 overflow-auto">
            {filtered.length === 0 ? (
              <li className="px-2 py-4 text-sm text-slate-500">{t('commandPalette.noMatch')}</li>
            ) : filtered.map((item) => (
              <li key={item.id}>
                <NativeButton
                  className={cn(
                    'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-start text-sm transition-colors',
                    'hover:bg-indigo-50 active:bg-indigo-100 focus-visible:bg-indigo-50 focus-visible:outline-none',
                    'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-200',
                  )}
                  onClick={() => {
                    onAction?.(item.id);
                    setOpen(false);
                  }}
                >
                  <span className={cn('min-w-0 truncate', TEXT_STRONG_CLASS)}><bdi>{item.label}</bdi></span>
                  {item.hint ? <span className={cn('ms-3 shrink-0 text-xs', TEXT_MUTED_CLASS)}><bdi>{item.hint}</bdi></span> : null}
                </NativeButton>
              </li>
            ))}
          </ul>
        </div>
      </AppDialogShell>
    </div>
  );
};
