import React, { useMemo, useState } from 'react';
import { ListPlus, Loader2, Plus, Search, X } from 'lucide-react';
import { AppButton, FormField, UiInput, UiTextarea } from '../../../shared/ui';
import { CreateEditModalShell } from '../../../shared/ui/CreateEditModalShell';
import type { EnqueueJobPayload } from '../../../shared/api/contracts/jobs/types';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { ServerFunctionPickerDialog, type ServerFunctionPickerItem } from '../../../shared/server-functions/ServerFunctionPickerDialog';
import { cn } from '../../../lib/utils';
import {
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

type JobEnqueueForm = EnqueueJobPayload & { payloadText: string };

type JobEnqueueModalProps = {
  open: boolean;
  form: JobEnqueueForm;
  functionCatalog: ServerFunctionPickerItem[];
  formError: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onFormChange: (next: JobEnqueueForm) => void;
};

export const JobEnqueueModal: React.FC<JobEnqueueModalProps> = ({
  open,
  form,
  functionCatalog,
  formError,
  isSaving,
  onClose,
  onSubmit,
  onFormChange,
}) => {
  const t = useOptionalCultureT();
  const [pickerOpen, setPickerOpen] = useState(false);

  const selectedFunction = useMemo(
    () => functionCatalog.find((item) => item.id === form.functionId) ?? null,
    [form.functionId, functionCatalog],
  );

  const payloadJsonObjectMsg = t(operationsKey('common.payloadJsonObject'));
  const payloadJsonInvalidMsg = t(operationsKey('common.payloadJsonInvalid'));
  const isPayloadFieldError = formError === payloadJsonObjectMsg || formError === payloadJsonInvalidMsg;
  const payloadError = isPayloadFieldError ? formError : null;
  const isFunctionFieldError = formError === t(operationsKey('jobs.validation.functionRequired'));
  // Picking a function clears its error without waiting for the next submit.
  const functionError = isFunctionFieldError && !form.functionId.trim() ? formError : null;
  const modalError = formError && !isPayloadFieldError && !isFunctionFieldError ? formError : null;

  if (!open) return null;

  return (
    <>
      <CreateEditModalShell
        size="2xl"
        ariaLabel={t(operationsKey('jobs.modal.title'))}
        title={(
          <span className="flex items-center gap-2">
            <ListPlus className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
            {t(operationsKey('jobs.modal.title'))}
          </span>
        )}
        onClose={isSaving ? () => undefined : onClose}
        footer={(
          <>
            <AppButton intent="cancel" size="sm" onClick={onClose} disabled={isSaving}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton intent="create" size="sm" onClick={onSubmit} disabled={isSaving}>
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {isSaving ? t(operationsKey('jobs.enqueueing')) : t(operationsKey('jobs.enqueue'))}
            </AppButton>
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          {modalError ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{modalError}</bdi></p> : null}
          <FormField label={t(operationsKey('common.serverFunction'))} required>
            <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <UiInput
                size="sm"
                dir={form.functionId ? 'ltr' : undefined}
                value={form.functionId}
                readOnly
                placeholder={t(operationsKey('jobs.modal.selectFunctionPlaceholder'))}
                ariaLabel={t(operationsKey('common.selectedServerFunction'))}
                isInvalid={Boolean(functionError)}
                errorMessage={functionError ?? undefined}
              />
              <AppButton
                intent="secondary"
                size="icon-sm"
                aria-label={t(operationsKey('common.pickServerFunctionAria'))}
                title={t(operationsKey('common.pickServerFunction'))}
                onClick={() => setPickerOpen(true)}
              >
                <Search className="h-4 w-4" />
              </AppButton>
            </div>
            {selectedFunction ? (
              <span className={cn('ps-[4px] text-xs', TEXT_MUTED_CLASS)}>
                <bdi dir="ltr" className="font-mono">{selectedFunction.method} {selectedFunction.path}</bdi>
              </span>
            ) : null}
            </div>
          </FormField>

          <FormField label={t(operationsKey('common.title'))}>
            <UiInput
              size="sm"
              value={form.title ?? ''}
              onChange={(event) => onFormChange({ ...form, title: event.target.value })}
              placeholder={selectedFunction?.name || t(operationsKey('common.optionalDisplayTitle'))}
            />
          </FormField>

          <FormField label={t(operationsKey('common.payloadJson'))}>
            <UiTextarea
              size="sm"
              value={form.payloadText}
              onChange={(event) => onFormChange({ ...form, payloadText: event.target.value })}
              className="font-mono text-xs min-h-[120px]"
              isInvalid={Boolean(payloadError)}
              errorMessage={payloadError ?? undefined}
              dir="ltr"
            />
          </FormField>
        </div>
      </CreateEditModalShell>

      <ServerFunctionPickerDialog
        open={pickerOpen}
        functions={functionCatalog}
        selectedId={form.functionId}
        onClose={() => setPickerOpen(false)}
        onSelect={(functionId) => onFormChange({
          ...form,
          functionId,
          title: form.title?.trim() ? form.title : (functionCatalog.find((item) => item.id === functionId)?.name ?? ''),
        })}
      />
    </>
  );
};
