import React, { useState } from 'react';
import { ShieldOff } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { useResetUserSecondFactorMutation, type UserRecord } from '../../../shared/api/queries/users';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { serverErrorText } from '../../../shared/lib/serverErrorText';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { ConfirmDialogShell } from '../../../shared/ui';

type UserSecondFactorResetModalProps = {
  user: UserRecord;
  onClose: () => void;
  onDone: (message: string) => void;
};

/** #327 — for a user who lost the phone and the recovery codes. */
export const UserSecondFactorResetModal: React.FC<UserSecondFactorResetModalProps> = ({ user, onClose, onDone }) => {
  const t = useOptionalCultureT();
  const reset = useResetUserSecondFactorMutation();
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setError(null);
    try {
      const { data } = await reset.mutateAsync(user.id);
      if (!data.success) {
        setError(serverErrorText(data, t) || t('users.secondFactor.failed'));
        return;
      }
      onDone(t(data.wasOn ? 'users.secondFactor.done' : 'users.secondFactor.wasOff'));
      onClose();
    } catch (cause) {
      setError(formatDeleteErrorMessage(cause, t, 'users.secondFactor.failed'));
    }
  };

  return (
    <ConfirmDialogShell
      size="md"
      title={t('users.secondFactor.reset')}
      icon={<ShieldOff className="h-3.5 w-3.5" />}
      onClose={onClose}
      onConfirm={() => void handleConfirm()}
      confirmIntent="destructive"
      confirmIcon={<ShieldOff className="h-3.5 w-3.5" />}
      confirmLabel={t('users.secondFactor.reset')}
      confirmingLabel={t('users.modal.processing')}
      isConfirming={reset.isPending}
      error={error ? <bdi>{error}</bdi> : null}
    >
      {interpolateOperationsTemplate(t('users.secondFactor.resetBody'), { name: user.username || user.email || String(user.id) })}
    </ConfirmDialogShell>
  );
};
