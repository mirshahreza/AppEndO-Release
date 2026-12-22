import React, { useState } from 'react';
import { Check, Loader2, MessageSquare, Pencil, Save, Send, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { buildDataUrlFromBase64 } from '../../../shared/lib/fileFieldUtils';
import { resolveUserAvatarXsSrc } from '../../../shared/api/contracts/users/avatar';
import {
  USERS_PROFILE_CHANGE_REASON,
  changeReasonValueSatisfiesPolicy,
} from '../../../shared/api/contracts/record-events';
import { useNamedApiChangeReasonPolicy } from '../../../shared/api/queries/namedApiChangeReason';
import type { BaseInfoOption, UserRecord } from '../../../shared/api/queries/users';
import { isCompanyPersonType, isIndividualPersonType } from '../../../shared/profile/personType';
import { useRecordSubjectHistory } from '../../../shared/lib/useRecordSubjectHistory';
import {
  AppButton,
  ChangeReasonFields,
  ConfirmDialogShell,
  CreateEditModalShell,
  RecordEventHistoryDialog,
  recordEventHistoryFieldChromeToggle,
  useRecordSubjectTimelineCopy,
  emptyChangeReason,
  type ChangeReasonValue,
} from '../../../shared/ui';
import { TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import type { EditUserForm } from '../types';
import {
  USER_PROFILE_HISTORY_FIELD_MAP,
  USER_PROFILE_TRACKED_FIELDS,
  restoreUserHistoryEvent,
} from '../restoreUserHistoryEvent';
import { resolveUserProfileChangeReasonGate } from '../userProfileSaveReason';
import { UserProfileFields } from './UserProfileFields';

const getUserProfilePreviewSrc = (user: UserRecord): string | null => resolveUserAvatarXsSrc(user);

const resolveEditProfileImagePreview = (user: UserRecord, editForm: EditUserForm): string | null => {
  if (editForm.profileImageRemoved) return null;
  if (editForm.profileImageBodyXs) {
    return buildDataUrlFromBase64(editForm.profileImageBodyXs, editForm.profileImageMime || 'image/jpeg');
  }
  return getUserProfilePreviewSrc(user);
};

export type UserFormModalProps = {
  open: boolean;
  editingUser: UserRecord;
  editForm: EditUserForm;
  onEditFormChange: React.Dispatch<React.SetStateAction<EditUserForm>>;
  genderOptions: BaseInfoOption[];
  personTypeOptions: BaseInfoOption[];
  editError: string | null;
  isSaving: boolean;
  onEditImageSelected: (file?: File | null) => Promise<void>;
  onClose: () => void;
  onSubmit: (reason: ChangeReasonValue) => void;
  onImageReadError: () => void;
  /** Admins: opens Send message for this person (#51). */
  onSendMessage?: () => void;
  /** Opens a direct message (inbox conversation) with this person. */
  onDirectMessage?: () => void;
};

export const UserFormModal: React.FC<UserFormModalProps> = (props) => {
  const t = useCultureT();
  const timelineCopy = useRecordSubjectTimelineCopy();
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState<ChangeReasonValue>(emptyChangeReason());
  const policy = useNamedApiChangeReasonPolicy('PUT', '/api/users/:id/profile', USERS_PROFILE_CHANGE_REASON);
  const history = useRecordSubjectHistory({
    subjectKind: 'base_users',
    subjectId: props.editingUser.id,
    fieldMap: USER_PROFILE_HISTORY_FIELD_MAP,
    trackedFields: USER_PROFILE_TRACKED_FIELDS,
    enabled: props.open,
  });

  if (!props.open) return null;

  const reasonGate = resolveUserProfileChangeReasonGate(props.editingUser, props.editForm, policy.reasonAsk);
  const reasonRequired = reasonGate === 'required';
  const canConfirm = changeReasonValueSatisfiesPolicy(reason, policy);

  const submitOrAskReason = () => {
    if (reasonGate === 'skip') {
      props.onSubmit(emptyChangeReason());
      return;
    }
    setReasonOpen(true);
  };

  const errorMessage = props.editError;
  const layoutPersonTypeCode = props.editingUser.person_type_code?.trim()
    || props.editForm.personTypeCode.trim()
    || '';
  const editTitle = isCompanyPersonType(layoutPersonTypeCode)
    ? t('users.modal.editCompanyTitle')
    : isIndividualPersonType(layoutPersonTypeCode)
      ? t('users.modal.editIndividualTitle')
      : t('users.modal.editTitle');

  return (
    <>
      <CreateEditModalShell
        size="xl"
        icon={<Pencil />}
        title={editTitle}
        ariaLabel={editTitle}
        subtitle={(
          <bdi className={`text-xs font-semibold ${TEXT_STRONG_CLASS}`}>
            {`${props.editingUser.email ?? props.editingUser.username} · #${props.editingUser.id}`}
          </bdi>
        )}
        onClose={props.onClose}
        closeOnEscape={!props.isSaving && !reasonOpen && !history.dialogOpen}
        showCloseButton={!props.isSaving}
        headerExtra={recordEventHistoryFieldChromeToggle(history)}
        footer={(
          <>
            {props.onDirectMessage || props.onSendMessage ? (
              <div className="me-auto flex flex-wrap items-center gap-2">
                {props.onDirectMessage ? (
                  <AppButton intent="utility" size="sm" onClick={props.onDirectMessage} disabled={props.isSaving}>
                    <MessageSquare className="h-3.5 w-3.5" />
                    {t('users.actions.directMessage')}
                  </AppButton>
                ) : null}
                {props.onSendMessage ? (
                  <AppButton intent="utility" size="sm" onClick={props.onSendMessage} disabled={props.isSaving}>
                    <Send className="h-3.5 w-3.5" />
                    {t('users.actions.sendMessage')}
                  </AppButton>
                ) : null}
              </div>
            ) : null}
            <AppButton intent="cancel" size="sm" onClick={props.onClose} disabled={props.isSaving}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton
              intent="primary"
              size="sm"
              onClick={submitOrAskReason}
              disabled={props.isSaving}
            >
              {props.isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {props.isSaving ? t('actions.saving') : t('actions.save')}
            </AppButton>
          </>
        )}
      >
        {errorMessage ? (
          <p role="alert" className="mb-3 text-xs font-semibold text-rose-600"><bdi>{errorMessage}</bdi></p>
        ) : null}

        <UserProfileFields
          values={props.editForm}
          layoutPersonTypeCode={layoutPersonTypeCode}
          personTypeOptions={props.personTypeOptions}
          onChange={(patch) => props.onEditFormChange((p) => ({ ...p, ...patch }))}
          genderOptions={props.genderOptions}
          history={history.available && history.fieldIconsVisible
            ? {
              available: true,
              onOpenField: history.openHistory,
            }
            : undefined}
          profileImage={{
            previewSrc: resolveEditProfileImagePreview(props.editingUser, props.editForm),
            previewMimeType: props.editForm.profileImageMime || props.editingUser.profile_image_mime || 'image/jpeg',
            onChange: props.onEditImageSelected,
            onError: props.onImageReadError,
          }}
        />
      </CreateEditModalShell>

      <RecordEventHistoryDialog
        open={history.dialogOpen}
        title={history.dialogField ? `${timelineCopy.title} · ${history.dialogField}` : timelineCopy.title}
        subjectKind="base_users"
        subjectId={props.editingUser.id}
        field={history.dialogField}
        fieldMap={USER_PROFILE_HISTORY_FIELD_MAP}
        onClose={history.closeHistory}
        onRestore={async (item) => {
          await restoreUserHistoryEvent(props.editingUser.id, item);
        }}
      />

      <ConfirmDialogShell
        open={reasonOpen}
        title={t('users.modal.confirmProfileSave')}
        icon={<Check className="h-4 w-4" />}
        iconToneClassName="text-indigo-600"
        onClose={() => setReasonOpen(false)}
        confirmIntent="primary"
        confirmDisabled={!canConfirm}
        confirmLabel={t('actions.save')}
        onConfirm={() => {
          if (!canConfirm) return;
          setReasonOpen(false);
          props.onSubmit(reason);
        }}
        isConfirming={props.isSaving}
      >
        <ChangeReasonFields
          required={reasonRequired}
          capture={policy.reasonCapture}
          vocabNodeId={policy.reasonVocabNodeId}
          includeGeneral={policy.reasonIncludeGeneral}
          value={reason}
          onChange={setReason}
        />
      </ConfirmDialogShell>
    </>
  );
};
