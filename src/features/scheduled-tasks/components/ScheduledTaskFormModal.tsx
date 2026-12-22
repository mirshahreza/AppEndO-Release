import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, Loader2, Search, X } from 'lucide-react';
import { FormField, UiCheckboxChoice, UiInput, UiTextarea } from '../../../shared/ui';
import { AppButton } from '../../../shared/ui/AppButton';
import { CreateEditModalShell } from '../../../shared/ui/CreateEditModalShell';
import type { ScheduledTaskEntry } from '../../../shared/api/contracts/scheduler/types';
import { useCronPreviewQuery } from '../../../shared/api/queries/scheduler';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { CronDesignerDialog } from './CronDesignerDialog';
import { ServerFunctionPickerDialog, type ServerFunctionPickerItem } from '../../../shared/server-functions/ServerFunctionPickerDialog';
import { cn } from '../../../lib/utils';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import {
  TEXT_SECONDARY_CLASS,
} from '../../../shared/ui/neutralTones';

type ScheduledTaskFormModalProps = {
  open: boolean;
  mode: 'create' | 'edit';
  form: ScheduledTaskEntry;
  functionCatalog: ServerFunctionPickerItem[];
  schedulerTimezone: string;
  formError: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onFormChange: (next: ScheduledTaskEntry) => void;
};

export const ScheduledTaskFormModal: React.FC<ScheduledTaskFormModalProps> = ({
  open,
  mode,
  form,
  functionCatalog,
  schedulerTimezone,
  formError,
  isSaving,
  onClose,
  onSubmit,
  onFormChange,
}) => {
  const t = useOptionalCultureT();
  const [payloadText, setPayloadText] = useState('{}');
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [functionPickerOpen, setFunctionPickerOpen] = useState(false);
  const [cronDesignerOpen, setCronDesignerOpen] = useState(false);
  const [saveAttempted, setSaveAttempted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPayloadText(JSON.stringify(form.payload ?? {}, null, 2));
    setPayloadError(null);
    setFunctionPickerOpen(false);
    setCronDesignerOpen(false);
  }, [open, form.payload]);

  useEffect(() => {
    if (open) setSaveAttempted(false);
  }, [open]);

  const cronPreview = useCronPreviewQuery(form.cron, schedulerTimezone, open);

  const previewLines = useMemo(
    () => cronPreview.data?.nextRuns?.map((run) => run.slice(0, 19).replace('T', ' ')) ?? [],
    [cronPreview.data?.nextRuns],
  );

  const selectedFunctionLabel = useMemo(() => {
    if (!form.functionId) return '';
    const match = functionCatalog.find((item) => item.id === form.functionId);
    if (!match) return form.functionId;
    return `${match.id} (${match.method} ${match.path})`;
  }, [form.functionId, functionCatalog]);

  if (!open) return null;

  const updateField = <K extends keyof ScheduledTaskEntry>(key: K, value: ScheduledTaskEntry[K]) => {
    onFormChange({ ...form, [key]: value });
  };

  const requiredError = (value: string, messageKey: string) => (
    saveAttempted && !value.trim() ? t(operationsKey(messageKey)) : undefined
  );
  const taskIdError = mode === 'create' ? requiredError(form.id, 'scheduler.validation.taskIdRequired') : undefined;
  const nameError = requiredError(form.name, 'scheduler.validation.nameRequired');
  const functionError = requiredError(form.functionId, 'jobs.validation.functionRequired');
  const cronError = requiredError(form.cron, 'scheduler.validation.cronRequired');

  const handleSubmit = () => {
    setSaveAttempted(true);
    const isIncomplete = !form.name.trim() || !form.functionId.trim() || !form.cron.trim()
      || (mode === 'create' && !form.id.trim());
    if (!isIncomplete) onSubmit();
  };

  const handlePayloadBlur = (raw = payloadText) => {
    try {
      const parsed = JSON.parse(raw || '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setPayloadError(t(operationsKey('common.payloadJsonObject')));
        return;
      }
      setPayloadError(null);
      updateField('payload', parsed as Record<string, unknown>);
    } catch {
      setPayloadError(t(operationsKey('common.invalidJsonPayload')));
    }
  };

  return (
    <>
      <CreateEditModalShell
        size="maximized"
        shellClassName={CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
        ariaLabel={t(operationsKey(mode === 'create' ? 'scheduler.createTitle' : 'scheduler.editTitle'))}
        title={(
          <span className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
            {t(operationsKey(mode === 'create' ? 'scheduler.createTitle' : 'scheduler.editTitle'))}
          </span>
        )}
        onClose={isSaving ? () => undefined : onClose}
        footer={(
          <>
            <AppButton intent="cancel" size="sm" disabled={isSaving} onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton intent="primary" size="sm" disabled={isSaving || Boolean(payloadError)} onClick={handleSubmit}>
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              {isSaving ? t('actions.saving') : t('actions.save')}
            </AppButton>
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          {formError ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{formError}</bdi></p> : null}

          {mode === 'create' ? (
            <FormField label={t(operationsKey('scheduler.taskId'))} required error={taskIdError}>
              <UiInput
                value={form.id}
              ariaLabel={t(operationsKey('scheduler.taskId'))}
              dir={form.id ? 'ltr' : undefined}
                onChange={(event) => updateField('id', event.target.value)}
                placeholder={t(operationsKey('scheduler.taskIdPlaceholder'))}
              />
            </FormField>
          ) : (
            <UiCheckboxChoice
              id="scheduled-task-enabled"
              checked={form.enabled}
              onChange={(checked) => updateField('enabled', checked)}
            >
              {t(operationsKey('common.enabled'))}
            </UiCheckboxChoice>
          )}

          <FormField label={t(operationsKey('common.name'))} required error={nameError}>
            <UiInput
              value={form.name}
              ariaLabel={t(operationsKey('common.name'))}
              onChange={(event) => updateField('name', event.target.value)}
            />
          </FormField>

          <FormField label={t(operationsKey('common.serverFunction'))} required>
            <div className="flex w-full items-center gap-2">
              <UiInput
                readOnly
                dir={selectedFunctionLabel ? 'ltr' : undefined}
                value={selectedFunctionLabel}
                placeholder={t(operationsKey('common.selectFunction'))}
                ariaLabel={t(operationsKey('common.selectedServerFunction'))}
                isInvalid={Boolean(functionError)}
                errorMessage={functionError}
              />
              <AppButton
                intent="secondary"
                size="icon-sm"
                title={t(operationsKey('common.pickServerFunction'))}
                aria-label={t(operationsKey('common.pickServerFunctionAria'))}
                onClick={() => setFunctionPickerOpen(true)}
              >
                <Search className="h-4 w-4" />
              </AppButton>
            </div>
          </FormField>

          <FormField label={t(operationsKey('scheduler.cronLabel'))} required hint={t(operationsKey('scheduler.cronHint'))}>
            <div>
            <div className="flex w-full items-center gap-2">
              <UiInput
                className="font-mono"
                dir="ltr"
                value={form.cron}
                onChange={(event) => updateField('cron', event.target.value)}
                placeholder="* * * * *"
                ariaLabel={t(operationsKey('scheduler.cronAria'))}
                isInvalid={Boolean(cronError)}
                errorMessage={cronError}
              />
              <AppButton
                intent="secondary"
                size="icon-sm"
                title={t(operationsKey('scheduler.openCronDesigner'))}
                aria-label={t(operationsKey('scheduler.openCronDesignerAria'))}
                onClick={() => setCronDesignerOpen(true)}
              >
                <CalendarClock className="h-4 w-4" />
              </AppButton>
            </div>
            {previewLines.length > 0 ? (
              <div className={cn('mt-1 ps-[4px] text-xs', TEXT_SECONDARY_CLASS)}>
                <p className="mb-1 font-semibold">{t(operationsKey('common.nextRuns'))}</p>
                {previewLines.map((line) => <p key={line} className="font-mono"><bdi dir="ltr">{line}</bdi></p>)}
              </div>
            ) : null}
            </div>
          </FormField>

          {mode === 'create' ? (
            <UiCheckboxChoice
              id="scheduled-task-enabled"
              checked={form.enabled}
              onChange={(checked) => updateField('enabled', checked)}
            >
              {t(operationsKey('common.enabled'))}
            </UiCheckboxChoice>
          ) : null}

          <FormField label={t(operationsKey('common.payloadJson'))}>
            <UiTextarea
              value={payloadText}
              onChange={(event) => {
                setPayloadText(event.target.value);
                handlePayloadBlur(event.target.value);
              }}
              className="font-mono text-xs"
              rows={4}
              dir="ltr"
              isInvalid={Boolean(payloadError)}
              errorMessage={payloadError ?? undefined}
              ariaLabel={t(operationsKey('common.payloadJson'))}
            />
          </FormField>

          <FormField label={t(operationsKey('common.note'))}>
            <UiTextarea
              value={form.note || ''}
              ariaLabel={t(operationsKey('common.note'))}
              onChange={(event) => updateField('note', event.target.value)}
              rows={2}
            />
          </FormField>
        </div>
      </CreateEditModalShell>

      <ServerFunctionPickerDialog
        open={functionPickerOpen}
        functions={functionCatalog}
        selectedId={form.functionId}
        onClose={() => setFunctionPickerOpen(false)}
        onSelect={(functionId) => updateField('functionId', functionId)}
      />

      <CronDesignerDialog
        open={cronDesignerOpen}
        value={form.cron}
        onClose={() => setCronDesignerOpen(false)}
        onApply={(cron) => updateField('cron', cron)}
      />
    </>
  );
};
