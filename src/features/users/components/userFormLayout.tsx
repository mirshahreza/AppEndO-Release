import React from 'react';
import { cn } from '../../../lib/utils';
import { FormField, FormSection, UiCheckboxChoice } from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';

export const USER_FORM_FIELD_LABEL_CLASS =
  `text-xs font-semibold ps-[4px] ${TEXT_SECONDARY_CLASS}`;

type UserFormSectionProps = {
  title: string;
  description?: string;
  /** When true, adds top spacing before this section (after the first group). */
  divided?: boolean;
  titleExtra?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
};

export const UserFormSection: React.FC<UserFormSectionProps> = ({
  title,
  description,
  divided = false,
  titleExtra,
  className,
  children,
}) => (
  <FormSection
    title={title}
    hint={description}
    divided={divided}
    titleExtra={titleExtra}
    className={className}
  >
    {children}
  </FormSection>
);

type UserFormFieldProps = {
  label: string;
  required?: boolean;
  /** Required value still missing: marks the field from first paint, without a message. */
  invalid?: boolean;
  error?: string | null;
  hint?: string;
  className?: string;
  labelExtra?: React.ReactNode;
  children: React.ReactNode;
};

export const UserFormField: React.FC<UserFormFieldProps> = ({
  label,
  required,
  invalid,
  error,
  hint,
  className,
  labelExtra,
  children,
}) => (
  <FormField
    label={label}
    required={required}
    error={error}
    invalid={Boolean(error) || invalid}
    hint={hint}
    className={className}
    labelExtra={labelExtra}
    feedbackPlacement="below"
  >
    {children}
  </FormField>
);

export const UserFormRoleOption: React.FC<{
  id: string;
  role: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}> = ({ id, role, checked, onCheckedChange }) => (
  <UiCheckboxChoice
    id={id}
    checked={checked}
    onChange={(nextChecked) => onCheckedChange(nextChecked)}
    className={cn(
      'rounded-md px-2 py-1.5 text-sm font-normal transition-colors',
      TEXT_DEFAULT_CLASS,
      checked ? 'bg-indigo-50/80' : 'hover:bg-slate-50',
    )}
  >
    <bdi>{role}</bdi>
  </UiCheckboxChoice>
);
