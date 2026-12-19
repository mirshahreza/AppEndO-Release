import React, { useCallback, useMemo, useState } from 'react';
import { useCultureT, useOptionalCulture } from '../../../core/culture/CultureContext';
import { apiFetch } from '../../../shared/api/client';
import { AppButton } from '../../../shared/ui/AppButton';
import { FormField, FormFieldLayoutProvider } from '../../../shared/ui/FormSection';
import { UiInput, UiSelect } from '../../../shared/ui/HeroFieldControls';
import { UiSwitch } from '../../../shared/ui/UiSwitch';
import { useEndoPanelDisplayName } from '../../../shared/ui/shell/endoDisplayNameContext';
import type { EndoApprovalForm, EndoApprovalFormField, EndoApprovalKind } from '../../../shared/api/contracts/ai/agentTypes';

const KIND_TRANSLATION_KEYS: Record<EndoApprovalKind, string> = {
  command: 'endo.approval.kind.command',
  api: 'endo.approval.kind.api',
  tool: 'endo.approval.kind.tool',
};

export type EndoApprovalCardItem = {
  approvalId: string;
  kind: EndoApprovalKind;
  subject: string;
  detail?: string;
  titleKey?: string;
  /** #31 (decision 13) — a runtime API's own title by culture id, shown instead of `titleKey`. */
  titleTexts?: Record<string, string>;
  /** #31 (decision 18) — an API call's arguments as an editable form. */
  form?: EndoApprovalForm;
};

type Status = 'pending' | 'sending' | 'approved' | 'denied' | 'failed' | 'invalid';

/** What the form holds while the user edits: text for inputs and selects, true/false for switches. */
type FormValue = string | boolean | undefined;

/**
 * The operation title on a card: a runtime API's own title in the user's culture (`titleTexts`,
 * English when that culture has none), else the translated `titleKey`.
 */
export const pickOperationTitle = (
  item: { titleKey?: string; titleTexts?: Record<string, string> },
  cultureId: string,
  t: (key: string) => string,
): string | undefined => {
  if (item.titleTexts) return item.titleTexts[cultureId] ?? item.titleTexts.us ?? Object.values(item.titleTexts)[0];
  return item.titleKey ? t(item.titleKey) : undefined;
};

/** `firstName` / `first_name` → `First name`. */
export const humanizeFieldName = (name: string): string => {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
};

export const initialApprovalFormValues = (form: EndoApprovalForm): Record<string, FormValue> => {
  const values: Record<string, FormValue> = {};
  for (const field of form.fields) {
    const value = form.values[field.name];
    if (field.type === 'boolean') {
      values[field.name] = typeof value === 'boolean' ? value : field.required ? false : undefined;
    } else {
      values[field.name] = field.secret || value === undefined || value === null ? '' : String(value);
    }
  }
  return values;
};

/** A form value as the field's type; undefined when it is empty or not a valid number. */
const typedValue = (field: EndoApprovalFormField, value: FormValue): unknown => {
  if (field.type === 'boolean') return typeof value === 'boolean' ? value : undefined;
  if (typeof value !== 'string' || value === '') return undefined;
  if (field.type === 'integer' || field.type === 'number') {
    const number = Number(value);
    if (!Number.isFinite(number) || (field.type === 'integer' && !Number.isInteger(number))) return undefined;
    return number;
  }
  if (field.enum) return field.enum.find((option) => String(option) === value) ?? value;
  return value;
};

/** The arguments Approve sends: a secret field left empty keeps the run's own value (server side). */
export const approvalFormArguments = (form: EndoApprovalForm, values: Record<string, FormValue>): Record<string, unknown> => {
  const output: Record<string, unknown> = {};
  for (const field of form.fields) {
    const value = typedValue(field, values[field.name]);
    if (value !== undefined) output[field.name] = value;
  }
  return output;
};

/** A required field the user still has to fill in (a secret field the run already has counts as filled). */
const needsValue = (form: EndoApprovalForm, field: EndoApprovalFormField, value: FormValue): boolean => {
  if (!field.required) return false;
  if (field.secret && !(form.missing ?? []).includes(field.name)) return false;
  return typedValue(field, value) === undefined;
};

/** True while a required field is still empty: Approve stays disabled. */
export const approvalFormIncomplete = (form: EndoApprovalForm, values: Record<string, FormValue>): boolean => (
  form.fields.some((field) => needsValue(form, field, values[field.name]))
);

const ApprovalFormFields: React.FC<{
  form: EndoApprovalForm;
  values: Record<string, FormValue>;
  disabled: boolean;
  onChange: (name: string, value: FormValue) => void;
}> = ({ form, values, disabled, onChange }) => {
  const t = useCultureT();
  const missing = new Set(form.missing ?? []);
  return (
    <FormFieldLayoutProvider layout="stack">
      <div className="mt-1.5 flex flex-col gap-1.5" data-testid="endo-approval-form">
        {form.fields.map((field) => {
          const value = values[field.name];
          const label = humanizeFieldName(field.name);
          const highlight = missing.has(field.name) && needsValue(form, field, value);
          const hint = field.secret ? [field.description, t('endo.approval.secretKeep')].filter(Boolean).join(' ') : field.description;
          if (field.type === 'boolean') {
            return (
              <FormField key={field.name} label={label} required={field.required} hint={hint} reserveHintSlot={false}>
                <UiSwitch
                  isSelected={value === true}
                  isDisabled={disabled}
                  onChange={(selected) => onChange(field.name, selected)}
                  aria-label={label}
                />
              </FormField>
            );
          }
          return (
            <FormField
              key={field.name}
              label={label}
              required={field.required}
              hint={hint}
              reserveHintSlot={false}
              error={highlight ? t('endo.approval.fieldRequired') : undefined}
            >
              {field.enum ? (
                <UiSelect
                  size="sm"
                  value={typeof value === 'string' ? value : ''}
                  placeholder={t('endo.approval.selectPlaceholder')}
                  isDisabled={disabled}
                  ariaLabel={label}
                  onChange={(event) => onChange(field.name, event.target.value)}
                >
                  {field.enum.map((option) => (
                    <option key={String(option)} value={String(option)}>{String(option)}</option>
                  ))}
                </UiSelect>
              ) : (
                <UiInput
                  size="sm"
                  type={field.secret ? 'password' : field.type === 'string' ? 'text' : 'number'}
                  value={typeof value === 'string' ? value : ''}
                  isDisabled={disabled}
                  autoDir={field.type === 'string' && !field.secret}
                  autoComplete={field.secret ? 'new-password' : 'off'}
                  aiAssist={false}
                  ariaLabel={label}
                  data-testid={`endo-approval-field-${field.name}`}
                  onChange={(event) => onChange(field.name, event.target.value)}
                />
              )}
            </FormField>
          );
        })}
      </div>
    </FormFieldLayoutProvider>
  );
};

/**
 * #201 — approval card for a risky EndO action. #31 — the run waits on its record until the user
 * decides, here or in the Personal Inbox; the decision goes to POST /api/ai/agent/approval (only
 * the run's own user can decide) and the run goes on. Decision 18 — an API call shows its input as
 * a form, pre-filled with the model's arguments; Approve sends the (possibly edited) arguments,
 * and an ask with `missing` fields asks the user to fill them in before the run continues.
 */
export const EndoApprovalCard: React.FC<{ approval: EndoApprovalCardItem }> = ({ approval }) => {
  const t = useCultureT();
  const cultureId = useOptionalCulture()?.cultureId ?? 'us';
  const displayName = useEndoPanelDisplayName();
  const [status, setStatus] = useState<Status>('pending');
  const { form } = approval;
  const [values, setValues] = useState<Record<string, FormValue>>(() => (form ? initialApprovalFormValues(form) : {}));
  const asksForMore = Boolean(form?.missing?.length);
  const hasFields = Boolean(form && form.fields.length > 0);
  const incomplete = useMemo(() => (form ? approvalFormIncomplete(form, values) : false), [form, values]);

  const onFieldChange = useCallback((name: string, value: FormValue) => {
    setValues((current) => ({ ...current, [name]: value }));
    setStatus((current) => (current === 'invalid' ? 'pending' : current));
  }, []);

  const decide = useCallback(async (decision: 'approved' | 'denied') => {
    setStatus('sending');
    try {
      const res = await apiFetch('/api/ai/agent/approval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approvalId: approval.approvalId,
          decision,
          ...(decision === 'approved' && form ? { arguments: approvalFormArguments(form, values) } : {}),
        }),
      });
      setStatus(res.ok ? decision : res.status === 400 && form ? 'invalid' : 'failed');
    } catch {
      setStatus('failed');
    }
  }, [approval.approvalId, form, values]);

  const open = status === 'pending' || status === 'sending' || status === 'invalid';
  const operationTitle = pickOperationTitle(approval, cultureId, t);
  const hint = asksForMore
    ? t('endo.approval.missingHint')
    : hasFields ? `${t('endo.approval.formHint')} ${t('endo.approval.hint')}` : t('endo.approval.hint');

  return (
    <div className="mb-2 rounded border border-amber-300 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-950" data-testid="endo-approval-card">
      <p className="font-medium">{t(asksForMore ? 'endo.approval.missingTitle' : 'endo.approval.title')}</p>
      <p className="mt-0.5 text-[10px] text-amber-800">
        {t(KIND_TRANSLATION_KEYS[approval.kind]).replaceAll('{name}', displayName)}
      </p>
      {operationTitle ? <p className="mt-1 font-medium" data-testid="endo-approval-operation">{operationTitle}</p> : null}
      <code className="mt-1 block break-all rounded bg-white/70 px-1.5 py-1 font-mono text-[10px]" dir="ltr">{approval.subject}</code>
      {!form && approval.detail ? (
        <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-white/70 px-1.5 py-1 font-mono text-[10px]" dir="ltr">{approval.detail}</pre>
      ) : null}
      {form && hasFields ? (
        <ApprovalFormFields form={form} values={values} disabled={!open || status === 'sending'} onChange={onFieldChange} />
      ) : null}
      {open ? (
        <>
          <p className="mt-1 text-[10px] text-amber-800">{hint}</p>
          {status === 'invalid' ? (
            <p className="mt-1 text-[10px] font-medium text-rose-700" role="alert">{t('endo.approval.invalidArguments')}</p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap gap-1">
            <AppButton
              type="button"
              size="sm"
              intent="primary"
              disabled={status === 'sending' || incomplete}
              onClick={() => { void decide('approved'); }}
            >
              {t(asksForMore ? 'endo.approval.continue' : 'endo.approval.approve')}
            </AppButton>
            <AppButton type="button" size="sm" intent="secondary" disabled={status === 'sending'} onClick={() => { void decide('denied'); }}>
              {t(asksForMore ? 'endo.approval.cancel' : 'endo.approval.deny')}
            </AppButton>
          </div>
        </>
      ) : (
        <p className="mt-1 text-[10px] font-medium" role="status">
          {status === 'approved' ? t('endo.approval.approved') : status === 'denied' ? t('endo.approval.denied') : t('endo.approval.failed')}
        </p>
      )}
    </div>
  );
};
