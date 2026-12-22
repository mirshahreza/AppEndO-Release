import React, { useEffect, useState } from 'react';
import { Loader2, Save, Webhook, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { ServerFunctionHookConfig, ServerFunctionHooksConfig } from '../api/contracts/server-functions/hooks';
import type { ServerFunctionMetadataJson } from '../api/contracts/server-functions/types';
import { formatDeleteErrorMessage } from '../api/mutationErrorMessage';
import { AppButton } from './AppButton';
import { CreateEditModalShell } from './CreateEditModalShell';
import { UiCheckboxChoice, UiCheckboxChoiceList } from './FormChoiceFields';
import { FormField } from './FormSection';
import { UiInput } from './HeroFieldControls';

type HookKind = 'before' | 'after';

const emptyHook = (): ServerFunctionHookConfig => ({ workflowName: '', fields: [] });

export const HOOKS_ACTION_ARIA_LABEL = 'Configure hooks';

/**
 * p-68 WHOOK Part C — "before/after execution, fire this workflow" toggle. Always fire-and-forget
 * (see `workflowHookFiring.ts`); this is purely a notification, not an interceptor over the
 * function's own input/output. Fields offered per side come from the function's own derived doc
 * metadata (`metadataJson.derived.docHints`) — no separate schema-introspection call needed.
 */
export const ServerFunctionHooksModal: React.FC<{
  open: boolean;
  titlePath: string;
  hooks: ServerFunctionHooksConfig;
  metadataJson?: ServerFunctionMetadataJson | null;
  disabled?: boolean;
  onClose: () => void;
  onChange: (hooks: ServerFunctionHooksConfig) => void;
  onSave: () => void | Promise<void>;
  /** The parent runs the save itself; blocks close and a second save. */
  isSaving?: boolean;
  /** Failure text from the parent. A rejected `onSave` is shown here without it. */
  error?: string | null;
}> = ({ open, titlePath, hooks, metadataJson, disabled = false, onClose, onChange, onSave, isSaving = false, error = null }) => {
  const t = useOptionalCultureT();
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const busy = isSaving || submitting;
  const visibleError = error ?? saveError;

  useEffect(() => {
    if (open) setSaveError(null);
  }, [open]);

  if (!open) return null;

  const handleSave = async () => {
    setSubmitting(true);
    setSaveError(null);
    try {
      await onSave();
    } catch (caught) {
      setSaveError(formatDeleteErrorMessage(caught, t, 'functionHooks.saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const docHints = metadataJson?.derived?.docHints;
  const inputFields = [...new Set([
    ...(docHints?.paramFields ?? []),
    ...(docHints?.queryFields ?? []),
    ...(docHints?.validationFields ?? []),
  ])];
  const outputFields = docHints?.outputFields ?? [];

  const updateHook = (kind: HookKind, patch: Partial<ServerFunctionHookConfig> | null) => {
    if (patch === null) {
      onChange({ ...hooks, [kind]: undefined });
      return;
    }
    onChange({ ...hooks, [kind]: { ...(hooks[kind] ?? emptyHook()), ...patch } });
  };

  const toggleField = (kind: HookKind, field: string) => {
    const current = hooks[kind] ?? emptyHook();
    const fields = current.fields.includes(field)
      ? current.fields.filter((item) => item !== field)
      : [...current.fields, field];
    updateHook(kind, { fields });
  };

  const renderSection = (kind: HookKind, label: string, availableFields: string[]) => {
    const config = hooks[kind];
    const enabled = Boolean(config);

    return (
      <div className="flex flex-col gap-2">
        <UiCheckboxChoice
          checked={enabled}
          disabled={disabled || busy}
          onChange={(checked) => updateHook(kind, checked ? emptyHook() : null)}
        >
          {label}
        </UiCheckboxChoice>

        {enabled ? (
          <div className="flex flex-col gap-2 ps-6">
            <FormField label={t('functionHooks.workflowName')}>
              <UiInput
                size="sm"
                aiAssist={false}
                autoDir={false}
                className="font-mono"
                placeholder="order-completed"
                value={config?.workflowName ?? ''}
                disabled={disabled || busy}
                ariaLabel={t('functionHooks.workflowName')}
                onChange={(e) => updateHook(kind, { workflowName: e.target.value })}
              />
            </FormField>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">
                {t(kind === 'before' ? 'functionHooks.inputFields' : 'functionHooks.outputFields')}
              </span>
              {availableFields.length === 0 ? (
                <p className="text-xs text-slate-500">{t('functionHooks.noFields')}</p>
              ) : (
                <UiCheckboxChoiceList
                  size="sm"
                  orientation="horizontal"
                  disabled={disabled || busy}
                  idPrefix={`${kind}-hook-field`}
                  options={availableFields.map((field) => ({
                    id: field,
                    label: <bdi className="font-mono">{field}</bdi>,
                    checked: config?.fields.includes(field) ?? false,
                    onChange: () => toggleField(kind, field),
                  }))}
                />
              )}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <CreateEditModalShell
      title={<>{t('functionHooks.title')}{' — '}<bdi>{titlePath}</bdi></>}
      ariaLabel={`${t('functionHooks.title')} — ${titlePath}`}
      icon={<Webhook />}
      size="md"
      onClose={onClose}
      closeDisabled={busy}
      onBackdropClick={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} disabled={busy}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={disabled || busy} onClick={() => void handleSave()}>
            {busy
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              : <Save className="h-3.5 w-3.5" aria-hidden />}
            {t(busy ? 'actions.saving' : 'functionHooks.save')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-xs text-slate-600">{t('functionHooks.intro')}</p>
        {renderSection('before', t('functionHooks.before'), inputFields)}
        {renderSection('after', t('functionHooks.after'), outputFields)}
        {visibleError ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{visibleError}</bdi></p> : null}
      </div>
    </CreateEditModalShell>
  );
};
