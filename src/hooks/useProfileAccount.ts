import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  profileQueryKeys,
  useChangeMyPasswordMutation,
  useDeleteMyAccountMutation,
} from '../shared/api/queries/profile';
import { formatDeleteErrorMessage } from '../shared/api/mutationErrorMessage';
import { isPasswordLongEnough, passwordMinLengthFor } from '../shared/api/contracts/auth/passwordPolicy';
import { useAuth } from '../contexts/AuthContext';
import { useOptionalCultureT } from '../core/culture/CultureContext';
import { authPublicKey, profileKey } from '../core/culture/translations/cultureKeyHelpers';
import { serverErrorText } from '../shared/lib/serverErrorText';

export function useProfileAccount() {
  const t = useOptionalCultureT();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const changeMyPasswordMutation = useChangeMyPasswordMutation();
  const deleteMyAccountMutation = useDeleteMyAccountMutation();

  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [isActiveSessionsOpen, setIsActiveSessionsOpen] = useState(false);
  const [isSecondFactorOpen, setIsSecondFactorOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changePasswordError, setChangePasswordError] = useState<string | null>(null);

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openMore = () => setIsMoreOpen(true);
  const closeMore = () => setIsMoreOpen(false);

  const openChangePassword = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setChangePasswordError(null);
    setIsChangePasswordOpen(true);
  };
  const closeChangePassword = () => {
    setIsChangePasswordOpen(false);
    setChangePasswordError(null);
  };

  const openDeleteAccount = () => {
    setDeletePassword('');
    setDeleteAcknowledged(false);
    setDeleteError(null);
    setIsDeleteAccountOpen(true);
  };
  const closeDeleteAccount = () => {
    setIsDeleteAccountOpen(false);
    setDeleteError(null);
  };

  const openActiveSessions = () => setIsActiveSessionsOpen(true);
  const closeActiveSessions = () => setIsActiveSessionsOpen(false);

  const openSecondFactor = () => setIsSecondFactorOpen(true);
  const closeSecondFactor = () => setIsSecondFactorOpen(false);

  const submitChangePassword = async () => {
    if (!isPasswordLongEnough(newPassword, passwordMinLengthFor(currentUser?.roles ?? []))) {
      setChangePasswordError(t(authPublicKey('passwordPolicy.tooShort')));
      return { success: false as const, requiresLogout: false as const };
    }
    if (newPassword !== confirmPassword) {
      setChangePasswordError(t(authPublicKey('passwordsDoNotMatch')));
      return { success: false as const, requiresLogout: false as const };
    }

    setChangePasswordError(null);
    try {
      const { data } = await changeMyPasswordMutation.mutateAsync({
        currentPassword,
        newPassword,
      });

      if (data.success) {
        closeChangePassword();
        return { success: true as const, requiresLogout: true as const };
      }

      setChangePasswordError(serverErrorText(data, t) || t(profileKey('errors.changePassword')));
      return { success: false as const, requiresLogout: false as const };
    } catch (error) {
      setChangePasswordError(formatDeleteErrorMessage(error, t, profileKey('errors.changePassword')));
      return { success: false as const, requiresLogout: false as const };
    }
  };

  const submitDeleteAccount = async () => {
    if (!deleteAcknowledged) {
      setDeleteError(t(profileKey('errors.deleteAccountAck')));
      return { success: false as const, requiresLogout: false as const };
    }
    if (!deletePassword) {
      setDeleteError(t(authPublicKey('passwordRequired')));
      return { success: false as const, requiresLogout: false as const };
    }

    setDeleteError(null);
    try {
      const { data } = await deleteMyAccountMutation.mutateAsync({ password: deletePassword });

      if (data.success) {
        void queryClient.removeQueries({ queryKey: profileQueryKeys.all });
        closeDeleteAccount();
        return { success: true as const, requiresLogout: true as const };
      }

      const errorKey = (data as { errorKey?: unknown }).errorKey;
      if (typeof errorKey === 'string' && errorKey) {
        setDeleteError(t(errorKey));
        return { success: false as const, requiresLogout: false as const };
      }
      setDeleteError(typeof data.error === 'string' ? data.error : t(profileKey('errors.deleteAccount')));
      return { success: false as const, requiresLogout: false as const };
    } catch (error) {
      setDeleteError(formatDeleteErrorMessage(error, t, profileKey('errors.deleteAccount')));
      return { success: false as const, requiresLogout: false as const };
    }
  };

  return {
    isMoreOpen,
    isChangePasswordOpen,
    isDeleteAccountOpen,
    isActiveSessionsOpen,
    isSecondFactorOpen,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    changePasswordError,
    deletePassword,
    setDeletePassword,
    deleteAcknowledged,
    setDeleteAcknowledged,
    deleteError,
    openMore,
    closeMore,
    openChangePassword,
    closeChangePassword,
    openDeleteAccount,
    closeDeleteAccount,
    openActiveSessions,
    closeActiveSessions,
    openSecondFactor,
    closeSecondFactor,
    submitChangePassword,
    submitDeleteAccount,
    isChangingPassword: changeMyPasswordMutation.isPending,
    isDeletingAccount: deleteMyAccountMutation.isPending,
  };
}
