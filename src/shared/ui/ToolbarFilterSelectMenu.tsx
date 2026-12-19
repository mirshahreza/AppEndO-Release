import React, { useMemo } from 'react';

import { cn } from '../../lib/utils';
import { UiSelectMenu, type UiSelectMenuOption } from './UiSelectMenu';
import { TOOLBAR_FILTER_SELECT_MENU_HOST_CLASS } from './surfaceClasses';

export const TOOLBAR_FILTER_MENU_ALL_OPTION_KEY = '__toolbar_filter_menu_all__';

export type ToolbarFilterSelectMenuOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type ToolbarFilterSelectMenuProps = {
  value: string;
  options: ReadonlyArray<ToolbarFilterSelectMenuOption>;
  onChange: (value: string) => void;
  ariaLabel?: string;
  allLabel?: string;
  /** When false, default option text is `allLabel` only (no `ariaLabel:` prefix). */
  allOptionPrefixWithAriaLabel?: boolean;
  isDisabled?: boolean;
  className?: string;
};

/**
 * Portaled menu select for compact filter rows (legacy field grid, electoral cascade).
 */
export const ToolbarFilterSelectMenu: React.FC<ToolbarFilterSelectMenuProps> = ({
  value,
  options,
  onChange,
  ariaLabel = 'Filter',
  allLabel = 'All',
  allOptionPrefixWithAriaLabel = true,
  isDisabled,
  className,
}) => {
  const normalizedAllLabel = String(allLabel ?? '').trim();
  const normalizedValue = String(value ?? '').trim();
  const allOptionLabel = normalizedAllLabel.length > 0
    ? (allOptionPrefixWithAriaLabel ? `${ariaLabel}: ${normalizedAllLabel}` : normalizedAllLabel)
    : ariaLabel;

  const menuOptions = useMemo((): UiSelectMenuOption[] => {
    const rows: UiSelectMenuOption[] = [
      {
        id: TOOLBAR_FILTER_MENU_ALL_OPTION_KEY,
        textValue: allOptionLabel,
        content: allOptionLabel,
      },
    ];
    for (const option of options) {
      if (!option.value || option.disabled) {
        continue;
      }
      rows.push({
        id: option.value,
        textValue: option.label,
        content: option.label,
      });
    }
    return rows;
  }, [allOptionLabel, options]);

  return (
    <UiSelectMenu
      size="sm"
      portaledMenu
      isDisabled={isDisabled}
      className={cn(TOOLBAR_FILTER_SELECT_MENU_HOST_CLASS, className)}
      ariaLabel={ariaLabel}
      selectedKey={normalizedValue.length > 0 ? normalizedValue : undefined}
      placeholder={allOptionLabel}
      options={menuOptions}
      listBoxClassName="max-h-64"
      onSelectionChange={(key) => {
        onChange(key === TOOLBAR_FILTER_MENU_ALL_OPTION_KEY ? '' : key);
      }}
      triggerClassName="w-full min-w-0"
      renderValue={(selected) => (
        <span className="min-w-0 flex-1 truncate text-start font-medium text-slate-700">
          {selected?.id === TOOLBAR_FILTER_MENU_ALL_OPTION_KEY
            ? allOptionLabel
            : (selected?.textValue ?? allOptionLabel)}
        </span>
      )}
    />
  );
};
