import React from 'react';
import { Lock, LockOpen } from 'lucide-react';
import type { UserRecord } from '../../../shared/api/queries/users';
import { useOptionalCulture } from '../../../core/culture/CultureContext';
import { CULTURE_ACTION_FALLBACK_LABELS } from '../../../core/culture/cultureShellKeys';
import {
  ChangeReasonFields,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  emptyChangeReason,
  type ChangeReasonValue,
} from '../../../shared/ui';
import {
  RECORD_CHANGE_REASON_LOCK,
  RECORD_CHANGE_REASON_UNLOCK,
  USERS_LOCK_CHANGE_REASON,
  changeReasonValueSatisfiesPolicy,
} from '../../../shared/api/contracts/record-events';
import { useNamedApiChangeReasonPolicy } from '../../../shared/api/queries/namedApiChangeReason';
import { formatProfileDisplayName } from '../utils';

export type UserLockConfirmModalProps = {
  user: UserRecord | null;
  isSaving: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (reason: ChangeReasonValue) => void;
};

export const UserLockConfirmModal: React.FC<UserLockConfirmModalProps> = ({
  user,
  isSaving,
  error = null,
  onCancel,
  onConfirm,
}) => {
  const culture = useOptionalCulture();
  const label = (key: string) => (
    culture?.ready ? culture.t(key) : CULTURE_ACTION_FALLBACK_LABELS[key] ?? key
  );
  const textDir = culture?.direction ?? 'ltr';
  const policy = useNamedApiChangeReasonPolicy('PATCH', '/api/users/:id/locked', USERS_LOCK_CHANGE_REASON);
  const [reason, setReason] = React.useState<ChangeReasonValue>(emptyChangeReason());

  // The dialog stays mounted, so each user starts with the reason code of the action it asks about.
  React.useEffect(() => {
    if (!user) return;
    setReason({ code: user.locked ? RECORD_CHANGE_REASON_UNLOCK : RECORD_CHANGE_REASON_LOCK, text: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only for another user or action
  }, [user?.id, user?.locked]);

  const reasonRequired = policy.reasonAsk === 'required';
  const canConfirm = changeReasonValueSatisfiesPolicy(reason, policy);

  if (!user) return null;

  const nextLocked = !user.locked;
  const loginLabel = user.email ?? user.username;
  const displayName = formatProfileDisplayName(user);

  const Icon = nextLocked ? Lock : LockOpen;
  const title = label(nextLocked ? 'users.lockTitle' : 'users.unlockTitle');

  return (
    <ConfirmDialogShell
      size="md"
      title={title}
      icon={<Icon className="h-4 w-4" />}
      iconToneClassName={nextLocked ? 'text-amber-600' : 'text-emerald-600'}
      onClose={onCancel}
      onConfirm={() => onConfirm(reason)}
      confirmIntent={nextLocked ? 'warning' : 'confirm'}
      confirmLabel={title}
      confirmIcon={<Icon className="h-3.5 w-3.5" />}
      confirmDisabled={!canConfirm}
      isConfirming={isSaving}
      confirmingLabel={label(nextLocked ? 'users.lockProcessing' : 'users.unlockProcessing')}
      error={error}
    >
      <div className="flex flex-col gap-3">
        <DestructiveConfirmBody
          dir={textDir}
          question={label(nextLocked ? 'users.lockQuestion' : 'users.unlockQuestion')}
          warning={label(nextLocked ? 'users.lockWarning' : 'users.unlockWarning')}
          entityName={loginLabel}
          entityDetail={`#${user.id}${displayName ? ` · ${displayName}` : ''}`}
        />
        <ChangeReasonFields
          required={reasonRequired}
          capture={policy.reasonCapture}
          vocabNodeId={policy.reasonVocabNodeId}
          includeGeneral={policy.reasonIncludeGeneral}
          value={reason}
          onChange={setReason}
        />
      </div>
    </ConfirmDialogShell>
  );
};
