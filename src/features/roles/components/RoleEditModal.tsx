import React, { useMemo } from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { Loader2, Pencil, Save, X } from 'lucide-react';
import { RECORD_CHANGE_REASON_REVERTED, type RecordEventPublicRow } from '../../../shared/api/contracts/record-events';
import { apiPut } from '../../../shared/api/client';
import {
  AppButton,
  CreateEditModalShell,
  RecordEventHistoryDialog,
  recordEventHistoryFieldChromeToggle,
  RecordForm,
  useRecordSubjectTimelineCopy,
} from '../../../shared/ui';
import { TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import {
  restoreRecordEventValue,
  useRecordSubjectHistory,
} from '../../../shared/lib/useRecordSubjectHistory';
import type { CrudSetGridColumn } from '../../../domain/component-designer/crudSetSpec';
import type { RoleFormState, RoleRecord } from '../types';
import { RoleEditAuditFooter } from './RoleEditAuditFooter';

type RoleEditModalProps = {
  role: RoleRecord | null;
  form: RoleFormState;
  onFormChange: (form: RoleFormState) => void;
  editError: string | null;
  isUpdating: boolean;
  onClose: () => void;
  onSubmit: () => void;
};

const ROLE_TRACKED_FIELDS = ['name', 'note'] as const;

export const RoleEditModal: React.FC<RoleEditModalProps> = ({
  role,
  form,
  onFormChange,
  editError,
  isUpdating,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();
  const formColumns = useMemo<CrudSetGridColumn[]>(() => [
    { field: 'name', label: t('columns.common.name'), formPlacement: 'main' },
    { field: 'note', label: t('columns.common.note'), formPlacement: 'main' },
  ], [t]);
  const timelineCopy = useRecordSubjectTimelineCopy();
  const history = useRecordSubjectHistory({
    subjectKind: 'base_roles',
    subjectId: role?.id,
    trackedFields: ROLE_TRACKED_FIELDS,
    enabled: Boolean(role),
  });

  if (!role) return null;

  const title = t('roles.form.editTitle');
  const historyFieldLabel = formColumns.find((column) => column.field === history.dialogField)?.label
    ?? history.dialogField;

  const restoreHistoryField = async (event: RecordEventPublicRow) => {
    if (event.field !== 'note') return;
    const value = restoreRecordEventValue(event.fromValue);
    if (value === undefined) return;
    await apiPut(`/api/roles/${role.id}`, {
      note: value == null ? null : String(value),
      __changeReasonCode: RECORD_CHANGE_REASON_REVERTED,
      __changeReasonText: 'Restored previous value',
      __revertedFromSeq: event.subjectSeq,
      __revertedFromEventId: event.id,
    });
    onFormChange({
      ...form,
      note: value == null ? '' : String(value),
    });
  };

  return (
    <>
      <CreateEditModalShell
        size="lg"
        title={(
          <span className="inline-flex min-w-0 items-center gap-2">
            <Pencil className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
            {title}
          </span>
        )}
        ariaLabel={title}
        subtitle={<bdi className={`text-xs font-semibold ${TEXT_STRONG_CLASS}`}>{role.name}</bdi>}
        onClose={onClose}
        closeOnEscape={!isUpdating && !history.dialogOpen}
        showCloseButton={!isUpdating}
        headerExtra={recordEventHistoryFieldChromeToggle(history)}
        auxiliaryFooter={<RoleEditAuditFooter role={role} />}
        auxiliaryFooterClassName="!mt-0 px-3"
        footer={(
          <>
            <AppButton intent="cancel" size="sm" onClick={onClose} disabled={isUpdating}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton intent="primary" size="sm" onClick={onSubmit} disabled={isUpdating}>
              {isUpdating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {isUpdating ? t('actions.saving') : t('actions.save')}
            </AppButton>
          </>
        )}
      >
        <div className="flex flex-col gap-3">
          {editError ? (
            <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{editError}</bdi></p>
          ) : null}
          <RecordForm
            mode="edit"
            columns={formColumns}
            fields={['name', 'note']}
            values={form}
            onChange={(next) => onFormChange({
              name: String(next.name ?? form.name),
              note: String(next.note ?? ''),
            })}
            lockedFields={['name']}
            historyTrackedFields={ROLE_TRACKED_FIELDS}
            onOpenFieldHistory={history.available && history.fieldIconsVisible ? history.openHistory : undefined}
          />
        </div>
      </CreateEditModalShell>
      <RecordEventHistoryDialog
        open={history.dialogOpen}
        title={history.dialogField ? `${timelineCopy.title} · ${historyFieldLabel}` : timelineCopy.title}
        subjectKind="base_roles"
        subjectId={role.id}
        field={history.dialogField}
        onClose={history.closeHistory}
        onRestore={(item) => void restoreHistoryField(item)}
      />
    </>
  );
};
