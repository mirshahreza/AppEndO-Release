import React, { useMemo, useState } from 'react';
import { Plus, UserPlus, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { AppButton } from './AppButton';
import { CreateEditModalShell } from './CreateEditModalShell';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { FormField } from './FormSection';
import { UiInput } from './HeroFieldControls';
import { QueryErrorPanel } from './QueryErrorPanel';
import { DIALOG_NESTED_BACKDROP_Z_CLASS } from './surfaceClasses';

export type AccessEntityPickerItem = {
  value: string;
  label: string;
  detail?: string;
};

export type AccessEntityPickerDialogProps = {
  open: boolean;
  title: string;
  items: AccessEntityPickerItem[];
  excludedValues: ReadonlySet<string>;
  isLoading?: boolean;
  emptyMessage?: string;
  /** The list did not load; shown instead of an empty list. */
  loadError?: string | null;
  onRetry?: () => void;
  onClose: () => void;
  onSelect: (value: string) => void;
};

export const AccessEntityPickerDialog: React.FC<AccessEntityPickerDialogProps> = ({
  open,
  title,
  items,
  excludedValues,
  isLoading = false,
  emptyMessage,
  loadError = null,
  onRetry,
  onClose,
  onSelect,
}) => {
  const t = useOptionalCultureT();
  const [search, setSearch] = useState('');

  const availableItems = useMemo(
    () => items.filter((item) => !excludedValues.has(item.value)),
    [excludedValues, items],
  );

  const filteredItems = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) {
      return availableItems;
    }
    return availableItems.filter((item) => (
      item.value.toLowerCase().includes(needle)
      || item.label.toLowerCase().includes(needle)
      || (item.detail?.toLowerCase().includes(needle) ?? false)
    ));
  }, [availableItems, search]);

  // A search without a hit is not an empty list.
  const resolvedEmptyMessage = availableItems.length === 0 && emptyMessage
    ? emptyMessage
    : t('picker.noMatchingItems');

  if (!open) {
    return null;
  }

  const handleSelect = (value: string) => {
    onSelect(value);
    setSearch('');
    onClose();
  };

  return (
    <CreateEditModalShell
      size="lg"
      backdropClassName={DIALOG_NESTED_BACKDROP_Z_CLASS}
      title={title}
      icon={<UserPlus />}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" aria-hidden />
          {t('actions.cancel')}
        </AppButton>
      )}
    >
      <div className="flex flex-col gap-3">
        <FormField label={t('picker.search')}>
          <UiInput
            size="sm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('picker.searchEllipsis')}
            ariaLabel={interpolateOperationsTemplate(t('picker.searchTitle'), { title })}
          />
        </FormField>

        <div className="max-h-[min(52vh,420px)] overflow-auto rounded-lg border border-slate-200">
          {isLoading ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">{t('grid.loadingEllipsis')}</div>
          ) : loadError ? (
            <QueryErrorPanel message={loadError} onRetry={onRetry} />
          ) : filteredItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">{resolvedEmptyMessage}</div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredItems.map((item) => (
                <li key={item.value}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item.value)}
                    className="flex w-full items-start gap-3 px-3 py-2.5 text-start transition-colors hover:bg-slate-50"
                  >
                    <Plus className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-800"><bdi>{item.label}</bdi></span>
                      {item.detail ? (
                        <span className="mt-0.5 block truncate font-mono text-xs text-slate-500"><bdi>{item.detail}</bdi></span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </CreateEditModalShell>
  );
};
