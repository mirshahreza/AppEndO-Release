import React, { createContext, useContext } from 'react';

/**
 * The visible label of the field row around a control. `FormField` and `SettingsField` provide it, and the
 * base inputs use it as their accessible name when the caller gives no `ariaLabel` or `label`.
 */
const FieldLabelContext = createContext<string | undefined>(undefined);

export const useFieldLabel = (): string | undefined => useContext(FieldLabelContext);

const CHANGE_HANDLER_PROPS = ['onChange', 'onValueChange', 'onSelectionChange'];

/** Controls in a field row that would take the row's label: editable, no name of their own, not a checkbox. */
const countUnnamedControls = (node: React.ReactNode): number => {
  let count = 0;
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement<Record<string, unknown>>(child)) return;
    const { props } = child;
    if (CHANGE_HANDLER_PROPS.some((name) => typeof props[name] === 'function')) {
      const isNamed = Boolean(props.ariaLabel || props['aria-label'] || props.label);
      const isToggle = props.checked !== undefined || props.isSelected !== undefined;
      if (!isNamed && !isToggle) count += 1;
      return;
    }
    if (typeof props.children !== 'function') count += countUnnamedControls(props.children as React.ReactNode);
  });
  return count;
};

/**
 * Names the control of a field row after the row's label. When several controls in the row have no name of
 * their own, none gets the label: the same name on all of them would mislead, so each needs its own `ariaLabel`.
 */
export const FieldLabelProvider: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <FieldLabelContext.Provider value={countUnnamedControls(children) > 1 ? undefined : label}>
    {children}
  </FieldLabelContext.Provider>
);
