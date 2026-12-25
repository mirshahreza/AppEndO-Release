import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { CULTURE_ACTION_FALLBACK_LABELS } from '../../../core/culture/cultureShellKeys';
import {
  type UserRecord,
  applyUsersListProfileImagePatch,
  useChangePasswordMutation,
  useCreateUserMutation,
  useDeleteUserMutation,
  useResetPasswordMutation,
  useSetUserLockedMutation,
  useUpdateUserProfileMutation,
  useUpdateUserRolesMutation,
} from '../../../shared/api/queries/users';
import {
  buildAttributeValuesPayload,
  fetchUserAttributes,
  useUpdateUserAttributesMutation,
} from '../../../shared/api/queries/attributeValues';
import { USER_PASSWORD_MISMATCH, USER_PASSWORD_TOO_SHORT } from '../../../shared/ui/userAdminPasswordModals';
import { EMPTY_FORM } from '../constants';
import { normalizeRoleSelection, userHasAdminRole, canDeleteUserRecord } from '../utils';
import { validateMembershipForm } from '../userFormValidation';
import type { UsersModalsState } from './useUsersModals';
import { serverErrorText } from '../../../shared/lib/serverErrorText';
import { PASSWORD_MIN_LENGTH } from '../../../shared/api/contracts/auth/passwordPolicy';

type UseUsersMutationsInput = UsersModalsState & {
  isAdmin: boolean;
  loginAs: (userId: number) => Promise<boolean>;
};

export function useUsersMutations(input: UseUsersMutationsInput) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const culture = useOptionalCulture();
  const t = useOptionalCultureT();
  const [lockUserError, setLockUserError] = useState<string | null>(null);
  const [isSavingAttributes, setIsSavingAttributes] = useState(false);
  const [deleteUserError, setDeleteUserError] = useState<string | null>(null);
  const toastText = (key: string) => (
    culture?.ready ? culture.t(key) : CULTURE_ACTION_FALLBACK_LABELS[key] ?? key
  );

  const {
    isAdmin,
    loginAs,
    showToast,
    form,
    setForm,
    closeCreateModal,
    setFormError,
    editingUser,
    editForm,
    attributeValues,
    cancelEdit,
    setEditError,
    changePasswordUser,
    setChangePasswordUser,
    newPassword,
    setNewPassword,
    setConfirmPassword,
    confirmPassword,
    setChangePasswordError,
    resetPasswordUser,
    setResetPasswordUser,
    setResetError,
    deleteUser,
    setDeleteUser,
    lockConfirmUser,
    setLockConfirmUser,
    setIsLoggingInAs,
    openEditProfile,
    openEditRoles,
    openEditAttributes,
  } = input;

  const createUserMutation = useCreateUserMutation();
  const updateUserProfileMutation = useUpdateUserProfileMutation();
  const updateUserRolesMutation = useUpdateUserRolesMutation();
  const updateUserAttributesMutation = useUpdateUserAttributesMutation();
  const changePasswordMutation = useChangePasswordMutation();
  const resetPasswordMutation = useResetPasswordMutation();
  const deleteUserMutation = useDeleteUserMutation();
  const setUserLockedMutation = useSetUserLockedMutation();

  const editFormRef = useRef(editForm);
  editFormRef.current = editForm;

  const handleCreate = async () => {
    const membershipError = validateMembershipForm(form);
    if (membershipError) {
      setFormError(toastText(membershipError));
      return;
    }

    setFormError(null);
    try {
      const { data, response } = await createUserMutation.mutateAsync({
        email: form.email.trim(),
        password: form.password,
        roles: normalizeRoleSelection(form.roles),
        firstName: form.firstName.trim() || undefined,
        lastName: form.lastName.trim() || undefined,
        fatherName: form.fatherName.trim() || undefined,
        grandfatherName: form.grandfatherName.trim() || undefined,
        nickname: form.nickname.trim() || undefined,
        nationalCode: form.nationalCode.trim() || undefined,
        birthYear: form.birthYear.trim() || undefined,
        birthMonth: form.birthMonth.trim() || undefined,
        birthDay: form.birthDay.trim() || undefined,
        genderCode: form.genderCode || undefined,
        personTypeCode: form.personTypeCode,
        companyName: form.companyName.trim() || undefined,
        registrationNumber: form.registrationNumber.trim() || undefined,
        website: form.website.trim() || undefined,
        profileImageBody: form.profileImageBody || undefined,
        profileImageBodyXs: form.profileImageBodyXs || undefined,
        profileImageMime: form.profileImageMime || undefined,
      });
      if (data.success) {
        setForm(EMPTY_FORM);
        closeCreateModal();
        showToast('success', toastText('feedback.userCreated'));
      } else {
        setFormError(
          (typeof data.error === 'string' ? data.error : undefined)
            ?? t(response.status === 413 ? 'users.form.imageTooLarge' : 'users.create.failed'),
        );
      }
    } catch (error) {
      setFormError(formatDeleteErrorMessage(error, t, 'users.create.failed'));
    }
  };

  const saveUserProfile = async (reason?: { code: string; text: string }) => {
    if (!editingUser) return;

    setEditError(null);
    try {
      const profileImagePayload = editForm.profileImageRemoved
        ? {
            profileImageBody: null,
            profileImageBodyXs: null,
            profileImageMime: null,
          }
        : editForm.profileImageBody
          ? {
              profileImageBody: editForm.profileImageBody,
              profileImageBodyXs: editForm.profileImageBodyXs ?? undefined,
              profileImageMime: editForm.profileImageMime ?? undefined,
            }
          : {};

      const { data, response } = await updateUserProfileMutation.mutateAsync({
        userId: editingUser.id,
        payload: {
          firstName: editForm.firstName.trim() || undefined,
          lastName: editForm.lastName.trim() || undefined,
          fatherName: editForm.fatherName.trim() || undefined,
          grandfatherName: editForm.grandfatherName.trim() || undefined,
          nickname: editForm.nickname.trim() || undefined,
          nationalCode: editForm.nationalCode.trim() || undefined,
          birthYear: editForm.birthYear.trim() || undefined,
          birthMonth: editForm.birthMonth.trim() || undefined,
          birthDay: editForm.birthDay.trim() || undefined,
          genderCode: editForm.genderCode || undefined,
          companyName: editForm.companyName.trim() || undefined,
          registrationNumber: editForm.registrationNumber.trim() || undefined,
          website: editForm.website.trim() || undefined,
          personTypeCode: editForm.personTypeCode || undefined,
          __changeReasonCode: reason?.code || undefined,
          __changeReasonText: reason?.text || undefined,
          ...profileImagePayload,
        },
      });
      if (data.success) {
        if (editForm.profileImageRemoved || editForm.profileImageBody) {
          applyUsersListProfileImagePatch(
            queryClient,
            editingUser.id,
            profileImagePayload,
            data.profile,
          );
        }
        cancelEdit();
        showToast('success', toastText('feedback.profileUpdated'));
      } else {
        setEditError(
          (typeof data.error === 'string' ? data.error : undefined)
            ?? t(response.status === 413 ? 'users.form.imageTooLarge' : 'users.form.saveFailed'),
        );
      }
    } catch (error) {
      setEditError(formatDeleteErrorMessage(error, t, 'users.form.saveFailed'));
    }
  };

  const saveUserRoles = useCallback(async (reason?: { code: string; text: string }) => {
    if (!editingUser) return;

    setEditError(null);
    const roles = normalizeRoleSelection(editFormRef.current.roles);
    try {
      const { data } = await updateUserRolesMutation.mutateAsync({
        userId: editingUser.id,
        payload: {
          roles,
          __changeReasonCode: reason?.code || undefined,
          __changeReasonText: reason?.text || undefined,
        },
      });
      if (data.success) {
        cancelEdit();
        showToast('success', toastText('feedback.rolesUpdated'));
      } else {
        setEditError(
          (typeof data.error === 'string' ? data.error : undefined)
            ?? t('users.roles.saveFailed'),
        );
      }
    } catch (error) {
      setEditError(formatDeleteErrorMessage(error, t, 'users.roles.saveFailed'));
    }
  }, [
    cancelEdit,
    editingUser,
    setEditError,
    showToast,
    t,
    toastText,
    updateUserRolesMutation,
  ]);

  const saveUserAttributes = async () => {
    if (!editingUser || isSavingAttributes) return;

    setEditError(null);
    setIsSavingAttributes(true);
    try {
      const userId = Number(editingUser.id);
      const attributesData = await fetchUserAttributes(userId);
      const { data } = await updateUserAttributesMutation.mutateAsync({
        userId,
        payload: buildAttributeValuesPayload(attributesData.items, attributeValues),
      });
      if (data.success) {
        cancelEdit();
        showToast('success', toastText('feedback.attributesUpdated'));
      } else {
        setEditError(typeof data.error === 'string' ? data.error : t('users.attributes.saveFailed'));
      }
    } catch (error) {
      setEditError(formatDeleteErrorMessage(error, t, 'users.attributes.saveFailed'));
    } finally {
      setIsSavingAttributes(false);
    }
  };

  const submitChangePassword = async () => {
    if (!changePasswordUser) return;
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setChangePasswordError(USER_PASSWORD_TOO_SHORT);
      return;
    }
    if (newPassword !== confirmPassword) {
      setChangePasswordError(USER_PASSWORD_MISMATCH);
      return;
    }

    setChangePasswordError(null);
    try {
      const { data } = await changePasswordMutation.mutateAsync({
        userId: changePasswordUser.id,
        payload: { newPassword },
      });
      if (data.success) {
        setChangePasswordUser(null);
        setNewPassword('');
        setConfirmPassword('');
        showToast('success', toastText('feedback.passwordChanged'));
      } else {
        setChangePasswordError(serverErrorText(data, t) || t('users.changePassword.failed'));
      }
    } catch (error) {
      setChangePasswordError(formatDeleteErrorMessage(error, t, 'users.changePassword.failed'));
    }
  };

  const submitResetPassword = async () => {
    if (!resetPasswordUser) return;

    setResetError(null);
    try {
      const { data } = await resetPasswordMutation.mutateAsync(resetPasswordUser.id);
      if (data.success) {
        setResetPasswordUser(null);
        showToast('success', t('users.resetPassword.done'));
      } else {
        setResetError(typeof data.error === 'string' ? data.error : t('users.resetPassword.failed'));
      }
    } catch (error) {
      setResetError(formatDeleteErrorMessage(error, t, 'users.resetPassword.failed'));
    }
  };

  const handleLoginAs = async (user: UserRecord) => {
    if (!isAdmin || userHasAdminRole(user)) return;
    setIsLoggingInAs(user.id);
    try {
      const ok = await loginAs(user.id);
      if (ok) {
        showToast('success', interpolateOperationsTemplate(t('users.loginAs.done'), { user: user.email }));
        navigate('/');
      } else {
        showToast('error', t('users.loginAs.failed'));
      }
    } catch (error) {
      showToast('error', formatDeleteErrorMessage(error, t, 'users.loginAs.failed'));
    } finally {
      setIsLoggingInAs(null);
    }
  };

  const confirmDelete = async (reason?: { code: string; text: string }) => {
    if (!deleteUser) return;

    if (!canDeleteUserRecord(deleteUser)) {
      setDeleteUser(null);
      showToast('error', t('users.delete.adminBlocked'));
      return;
    }

    const userId = deleteUser.id;
    setDeleteUserError(null);
    try {
      const { data } = await deleteUserMutation.mutateAsync({
        userId,
        payload: {
          ...(reason?.code.trim() ? { __changeReasonCode: reason.code.trim() } : {}),
          ...(reason?.text.trim() ? { __changeReasonText: reason.text.trim() } : {}),
        },
      });
      if (!data.success) {
        setDeleteUserError(typeof data.error === 'string' && data.error.trim() ? data.error : t('confirmDelete.failed'));
        return;
      }
      setDeleteUser(null);
      showToast('success', toastText('feedback.userDeleted'));
    } catch (error) {
      setDeleteUserError(formatDeleteErrorMessage(error, t));
    }
  };

  const handleToggleLocked = (user: UserRecord) => {
    setLockUserError(null);
    setLockConfirmUser(user);
  };

  const confirmToggleLocked = async (reason?: { code: string; text: string }) => {
    if (!lockConfirmUser) return;

    const nextLocked = !lockConfirmUser.locked;
    setLockUserError(null);
    try {
      const { data } = await setUserLockedMutation.mutateAsync({
        userId: lockConfirmUser.id,
        locked: nextLocked,
        __changeReasonCode: reason?.code,
        __changeReasonText: reason?.text,
      });
      if (data.success) {
        setLockConfirmUser(null);
        showToast('success', nextLocked ? toastText('feedback.userLocked') : toastText('feedback.userUnlocked'));
      } else {
        setLockUserError(typeof data.error === 'string' && data.error.trim() ? data.error : t('users.lockFailed'));
      }
    } catch (error) {
      setLockUserError(formatDeleteErrorMessage(error, t, 'users.lockFailed'));
    }
  };

  const isEditSaving =
    updateUserProfileMutation.isPending
    || updateUserRolesMutation.isPending
    || isSavingAttributes;

  return {
    handleCreate,
    createUserMutation,
    saveUserProfile,
    saveUserRoles,
    saveUserAttributes,
    isEditSaving,
    submitChangePassword,
    changePasswordMutation,
    submitResetPassword,
    resetPasswordMutation,
    confirmDelete,
    handleToggleLocked,
    confirmToggleLocked,
    setUserLockedMutation,
    handleLoginAs,
    openEditProfile,
    openEditRoles,
    openEditAttributes,
    setDeleteUser: wrapRequestDelete((user) => {
      setDeleteUserError(null);
      setDeleteUser(user);
    }),
    deleteUserError,
    lockUserError,
    deleteUserMutation,
  };
}

function wrapRequestDelete(
  setDeleteUser: (user: UserRecord | null) => void,
): (user: UserRecord | null) => void {
  return (user) => {
    if (user == null) {
      setDeleteUser(null);
      return;
    }
    if (!canDeleteUserRecord(user)) return;
    setDeleteUser(user);
  };
}
