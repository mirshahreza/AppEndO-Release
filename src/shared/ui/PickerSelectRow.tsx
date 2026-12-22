import React from 'react';
import { cn } from '../../lib/utils';
import { UiCheckbox } from './HeroFieldControls';
import { NativeButton } from './NativeButton';

const ROW_CLASS = 'flex w-full items-center gap-3 py-2.5 text-start transition-colors';

export type PickerSelectRowProps = {
  /** Multiple pick shows the catalog checkbox; a single pick is one button. Default true. */
  multiple?: boolean;
  selected: boolean;
  disabled?: boolean;
  /** Accessible name of the checkbox: the row's own title. */
  label: string;
  onToggle: () => void;
  className?: string;
  children: React.ReactNode;
};

/** One row of a people, role or model picker list: whole row clickable, standard selected wash. */
export const PickerSelectRow: React.FC<PickerSelectRowProps> = ({
  multiple = true,
  selected,
  disabled = false,
  label,
  onToggle,
  className,
  children,
}) => {
  const rowClass = cn(
    ROW_CLASS,
    selected ? 'bg-indigo-50/80' : 'hover:bg-surface-panel-muted',
    disabled && 'opacity-60',
    className,
  );
  if (!multiple) {
    return (
      <NativeButton aria-pressed={selected} disabled={disabled} onClick={onToggle} className={rowClass}>
        {children}
      </NativeButton>
    );
  }
  return (
    <div className={cn(rowClass, !disabled && 'cursor-pointer')} onClick={disabled ? undefined : onToggle}>
      {/* The checkbox handles its own click and keyboard; the row must not toggle a second time. */}
      <span className="inline-flex shrink-0" onClick={(event) => event.stopPropagation()}>
        <UiCheckbox checked={selected} isDisabled={disabled} ariaLabel={label} onChange={onToggle} />
      </span>
      {children}
    </div>
  );
};
