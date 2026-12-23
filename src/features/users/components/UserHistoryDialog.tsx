import React from 'react';
import { RecordEventHistoryDialog } from '../../../shared/ui';
import { USER_PROFILE_HISTORY_FIELD_MAP } from '../../../shared/lib/recordEventHistoryFields';
import { restoreUserHistoryEvent } from '../restoreUserHistoryEvent';

type UserHistoryDialogProps = {
  userId: number | null;
  subjectName?: string;
  open: boolean;
  onClose: () => void;
};

export const UserHistoryDialog: React.FC<UserHistoryDialogProps> = ({
  userId,
  subjectName,
  open,
  onClose,
}) => (
  <RecordEventHistoryDialog
    open={open && userId != null}
    subjectName={subjectName}
    subjectKind="base_users"
    subjectId={userId}
    fieldMap={USER_PROFILE_HISTORY_FIELD_MAP}
    onClose={onClose}
    onRestore={userId == null ? undefined : (item) => restoreUserHistoryEvent(userId, item)}
  />
);
