import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, KeyRound, Loader2, Pencil, RefreshCw, Trash2, UserRound, X } from 'lucide-react';
import type { ProfileFieldValueItem } from '../../shared/api/contracts/profile/profileFieldSettings';
import { getProfileImageSrc } from '../../features/users/utils';
import type { UserProfileRecord } from '../../shared/api/queries/profile';
import {
  buildProfileFieldValuesPayload,
  profileFieldValuesToFormState,
  useMyEditableProfileFieldsQuery,
  useUpdateMyEditableProfileFieldsMutation,
  isProfileFieldValueItemEditable,
} from '../../shared/api/queries/profileFieldValues';
import { profileQueryKeys } from '../../shared/api/queries/profile';
import { normalizeBaseInfoOptions, type BaseInfoOption } from '../../shared/api/queries/users';
import { ProfileFieldsForm } from './ProfileFieldsForm';
import { isPasswordLongEnough, passwordMinLengthFor } from '../../shared/api/contracts/auth/passwordPolicy';
import {
  AppButton,
  AppToast,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormSection,
  PasswordStrengthHints,
  UiCheckboxChoice,
  UiPasswordInput,
  resolveFormFieldPairGridClass,
  PhoneNumberDisplay,
} from '../../shared/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useCultureT } from '../../core/culture/CultureContext';
import { useBaseInfoOptionsQuery } from '../../shared/api/queries/base-info';
import {
  PROFILE_GENDER_BASE_INFO_ROOT,
  PROFILE_PERSON_TYPE_BASE_INFO_ROOT,
} from '../../shared/profile/profileBaseInfoRoots';
import { authPublicKey, profileKey } from '../../core/culture/translations/cultureKeyHelpers';
import { formatDeleteErrorMessage } from '../../shared/api/mutationErrorMessage';
import { resolvePhoneContactLinks } from '../../shared/lib/phoneContactLinks';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../shared/ui/neutralTones';

const FieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <label className={`text-xs font-normal ps-[4px] ${TEXT_MUTED_CLASS}`}>{children}</label>
);

const formatReadOnlyValue = (value: string | null | undefined, emptyValue: string) => {
  if (value === null || value === undefined) return emptyValue;
  const trimmed = value.trim();
  return trimmed || emptyValue;
};

const ReadOnlyDetail: React.FC<{
  label: string;
  value: string | null | undefined;
  className?: string;
  phoneContactActions?: boolean;
}> = ({ label, value, className, phoneContactActions = false }) => {
  const t = useCultureT();
  const emptyValue = t(profileKey('emptyValue'));
  const display = formatReadOnlyValue(value, emptyValue);
  const phoneText = value?.trim() ?? '';

  const links = phoneContactActions ? resolvePhoneContactLinks(phoneText) : null;

  return (
  <div className={`flex flex-col gap-[2px] ${className ?? ''}`}>
    <FieldLabel>{label}</FieldLabel>
    {links ? (
      <PhoneNumberDisplay
        phone={phoneText}
        className="max-w-full"
        textClassName={`text-xs font-semibold tabular-nums ${TEXT_STRONG_CLASS}`}
      />
    ) : (
      <div className={`flex h-8 min-h-8 items-center rounded-md border px-2.5 text-xs font-semibold ${BORDER_DEFAULT_CLASS} ${SURFACE_BG_CLASS} ${TEXT_STRONG_CLASS}`}>
        <bdi className="min-w-0 truncate" title={display}>{display}</bdi>
      </div>
    )}
  </div>
  );
};

const ProfileImageReadOnlySection: React.FC<{ previewSrc: string | null }> = ({ previewSrc }) => {
  const t = useCultureT();
  return (
  <section>
    <div className="flex flex-col items-center gap-[2px]">
      <FieldLabel>{t(profileKey('sections.profileImage'))}</FieldLabel>
      <div
        className={`w-[112px] h-[112px] rounded-md border bg-slate-50 flex items-center justify-center overflow-hidden ${BORDER_DEFAULT_CLASS}`}
        role="img"
        aria-label={t(profileKey('image.previewAria'))}
      >
        {previewSrc ? (
          <img src={previewSrc} alt={t(profileKey('image.alt'))} className="h-full w-full object-cover" />
        ) : (
          <span className={`text-xs ${TEXT_SUBTLE_CLASS}`}>{t(profileKey('image.noImage'))}</span>
        )}
      </div>
    </div>
  </section>
  );
};

/** Icon + text for a dialog header; pass the plain text as `ariaLabel` too. */
const DialogIconTitle: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
  <span className="inline-flex items-center gap-2">
    <span className="inline-flex shrink-0" aria-hidden>{icon}</span>
    {children}
  </span>
);

const resolveOptionLabel = (options: BaseInfoOption[], code: string | null | undefined) => {
  if (!code?.trim()) return null;
  return options.find((option) => option.id === code)?.label ?? code;
};

type ProfileMoreModalProps = {
  open: boolean;
  profile: UserProfileRecord | null;
  userId?: number | null;
  onClose: () => void;
};

export const ProfileMoreModal: React.FC<ProfileMoreModalProps> = ({
  open,
  profile,
  userId,
  onClose,
}) => {
  const t = useCultureT();
  const [isEditOpen, setIsEditOpen] = useState(false);

  const editableQuery = useMyEditableProfileFieldsQuery(userId, open);
  const profileFieldItems = editableQuery.data ?? [];
  const canEditProfileFields = profileFieldItems.some(isProfileFieldValueItemEditable);

  const genderOptionsQuery = useBaseInfoOptionsQuery(PROFILE_GENDER_BASE_INFO_ROOT, { enabled: open });
  const personTypeOptionsQuery = useBaseInfoOptionsQuery(PROFILE_PERSON_TYPE_BASE_INFO_ROOT, { enabled: open });
  const genderOptions = genderOptionsQuery.data
    ? normalizeBaseInfoOptions(genderOptionsQuery.data, PROFILE_GENDER_BASE_INFO_ROOT)
    : [];
  const personTypeOptions = personTypeOptionsQuery.data
    ? normalizeBaseInfoOptions(personTypeOptionsQuery.data, PROFILE_PERSON_TYPE_BASE_INFO_ROOT)
    : [];

  useEffect(() => {
    if (!open) {
      setIsEditOpen(false);
    }
  }, [open]);

  if (!open || !profile) return null;

  const profilePreviewSrc = getProfileImageSrc(profile, 'full') ?? getProfileImageSrc(profile, 'xs');
  const genderLabel = resolveOptionLabel(genderOptions, profile.gender_code);
  const personTypeLabel = resolveOptionLabel(personTypeOptions, profile.person_type_code);

  return (
    <>
      <CreateEditModalShell
        size="xl"
        backdropClassName="z-[170]"
        ariaLabel={t(profileKey('modals.accountDetails'))}
        title={(
          <DialogIconTitle icon={<UserRound className="h-4 w-4" />}>{t(profileKey('modals.accountDetails'))}</DialogIconTitle>
        )}
        onClose={onClose}
        closeOnEscape={!isEditOpen}
        footer={(
          <>
            <AppButton intent="cancel" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t(profileKey('actions.close'))}
            </AppButton>
            {canEditProfileFields ? (
              <AppButton intent="primary" onClick={() => setIsEditOpen(true)}>
                <Pencil className="w-3.5 h-3.5" />
                {t(profileKey('actions.editProfile'))}
              </AppButton>
            ) : null}
          </>
        )}
      >
        <div className="flex flex-col gap-1">
          {editableQuery.isError ? (
            <div className="flex flex-wrap items-center gap-2" role="alert">
              <p className="text-xs font-semibold text-rose-600">{t(profileKey('errors.loadEditableFields'))}</p>
              <AppButton
                intent="utility"
                size="sm"
                disabled={editableQuery.isFetching}
                onClick={() => { void editableQuery.refetch(); }}
              >
                {editableQuery.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
                {t('errors.retry')}
              </AppButton>
            </div>
          ) : null}
          <ProfileImageReadOnlySection previewSrc={profilePreviewSrc} />

          <FormSection title={t(profileKey('sections.accountAccess'))}>
            <div className={resolveFormFieldPairGridClass(true)}>
              <ReadOnlyDetail label={t(profileKey('fields.username'))} value={profile.username} />
              <ReadOnlyDetail label={t(profileKey('fields.phone'))} value={profile.phone} phoneContactActions />
            </div>
            <ReadOnlyDetail label={t(profileKey('fields.email'))} value={profile.email} />
          </FormSection>

          <FormSection title={t(profileKey('sections.personalInformation'))} divided>
            <div className={resolveFormFieldPairGridClass(true)}>
              <ReadOnlyDetail label={t(profileKey('fields.firstName'))} value={profile.firstname} />
              <ReadOnlyDetail label={t(profileKey('fields.lastName'))} value={profile.lastname} />
              <ReadOnlyDetail label={t(profileKey('fields.fatherName'))} value={profile.fathername} />
              <ReadOnlyDetail label={t(profileKey('fields.grandfatherName'))} value={profile.grandfathername} />
            </div>
            <ReadOnlyDetail label={t(profileKey('fields.nickname'))} value={profile.nickname} />
          </FormSection>

          <FormSection title={t(profileKey('sections.identity'))} divided>
            <div className={resolveFormFieldPairGridClass(true)}>
              <ReadOnlyDetail label={t(profileKey('fields.nationalCode'))} value={profile.national_code} />
              <ReadOnlyDetail label={t(profileKey('fields.gender'))} value={genderLabel} />
            </div>
            <ReadOnlyDetail label={t(profileKey('fields.personType'))} value={personTypeLabel} />
          </FormSection>

          <FormSection title={t(profileKey('sections.birthDate'))} divided>
            <div className="grid grid-cols-3 gap-2">
              <ReadOnlyDetail label={t(profileKey('fields.year'))} value={profile.birth_year} />
              <ReadOnlyDetail label={t(profileKey('fields.month'))} value={profile.birth_month} />
              <ReadOnlyDetail label={t(profileKey('fields.day'))} value={profile.birth_day} />
            </div>
          </FormSection>
        </div>
      </CreateEditModalShell>

      <ProfileFieldsEditModal
        open={isEditOpen}
        items={profileFieldItems}
        onClose={() => setIsEditOpen(false)}
      />
    </>
  );
};

type ProfileFieldsEditModalProps = {
  open: boolean;
  items: ProfileFieldValueItem[];
  onClose: () => void;
};

export const ProfileFieldsEditModal: React.FC<ProfileFieldsEditModalProps> = ({
  open,
  items,
  onClose,
}) => {
  const t = useCultureT();
  const { refreshSession } = useAuth();
  const queryClient = useQueryClient();
  const updateMutation = useUpdateMyEditableProfileFieldsMutation();
  const [valuesByProfileField, setValuesByProfileField] = useState<Record<string, unknown>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success'; text: string } | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }

    if (!wasOpenRef.current) {
      setValuesByProfileField(profileFieldValuesToFormState(items));
      setSaveError(null);
      wasOpenRef.current = true;
      return;
    }

    setValuesByProfileField((current) => (
      Object.keys(current).length > 0 ? current : profileFieldValuesToFormState(items)
    ));
  }, [open, items]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // The success toast outlives the dialog, which closes as soon as the save lands.
  const toastElement = toast ? <AppToast type={toast.type} text={toast.text} /> : null;

  if (!open) return toastElement;

  const handleSave = async () => {
    if (isSaving) return;
    setSaveError(null);
    setIsSaving(true);
    try {
      const payload = buildProfileFieldValuesPayload(items, valuesByProfileField);
      const { data, response } = await updateMutation.mutateAsync(payload);

      if (!response.ok || !data.success) {
        setSaveError(typeof data.error === 'string' && data.error.trim()
          ? data.error
          : t(profileKey('errors.saveProfileFields')));
        return;
      }
    } catch (error) {
      setSaveError(formatDeleteErrorMessage(error, t, profileKey('errors.saveProfileFields')));
      return;
    } finally {
      setIsSaving(false);
    }

    setToast({ type: 'success', text: t(profileKey('success.profileFieldsSaved')) });
    onClose();
    await Promise.all([
      refreshSession(),
      queryClient.refetchQueries({ queryKey: profileQueryKeys.all }),
    ]).catch(() => undefined);
  };

  const requestClose = () => {
    if (!isSaving) onClose();
  };

  return (
    <>
      {toastElement}
      <CreateEditModalShell
        size="lg"
        backdropClassName="z-[180]"
        ariaLabel={t(profileKey('modals.editProfile'))}
        title={(
          <DialogIconTitle icon={<Pencil className="h-4 w-4" />}>{t(profileKey('modals.editProfile'))}</DialogIconTitle>
        )}
        onClose={requestClose}
        closeOnEscape={!isSaving}
        footer={(
          <>
            <AppButton intent="cancel" onClick={requestClose} disabled={isSaving}>
              <X className="h-3.5 w-3.5" />
              {t(profileKey('actions.cancel'))}
            </AppButton>
            <AppButton intent="primary" onClick={() => void handleSave()} disabled={isSaving}>
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
              {isSaving ? t(profileKey('actions.saving')) : t(profileKey('actions.saveChanges'))}
            </AppButton>
          </>
        )}
      >
        <ProfileFieldsForm
          items={items}
          valuesByProfileField={valuesByProfileField}
          onValueChange={(profileField, value) => {
            setValuesByProfileField((current) => ({ ...current, [profileField]: value }));
          }}
          disabled={isSaving}
        />
        {saveError ? <p role="alert" className="mt-3 text-xs font-semibold text-rose-600"><bdi>{saveError}</bdi></p> : null}
      </CreateEditModalShell>
    </>
  );
};

type ProfileChangePasswordModalProps = {
  open: boolean;
  error: string | null;
  isSaving: boolean;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  onCurrentPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const ProfileChangePasswordModal: React.FC<ProfileChangePasswordModalProps> = ({
  open,
  error,
  isSaving,
  currentPassword,
  newPassword,
  confirmPassword,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onClose,
  onSubmit,
}) => {
  const t = useCultureT();
  const { currentUser } = useAuth();
  const minLength = passwordMinLengthFor(currentUser?.roles ?? []);
  const canSubmit = Boolean(currentPassword.trim())
    && newPassword === confirmPassword
    && isPasswordLongEnough(newPassword, minLength);

  if (!open) return null;

  const requestClose = () => {
    if (!isSaving) onClose();
  };
  const passwordsDiffer = confirmPassword.length > 0 && newPassword !== confirmPassword;

  return (
    <CreateEditModalShell
      size="md"
      backdropClassName="z-[170]"
      ariaLabel={t(profileKey('modals.changePassword'))}
      title={(
        <DialogIconTitle icon={<KeyRound className="h-4 w-4" />}>{t(profileKey('modals.changePassword'))}</DialogIconTitle>
      )}
      onClose={requestClose}
      closeOnEscape={!isSaving}
      footer={(
        <>
          <AppButton intent="cancel" onClick={requestClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" />
            {t(profileKey('actions.cancel'))}
          </AppButton>
          <AppButton intent="primary" onClick={onSubmit} disabled={isSaving || !canSubmit}>
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <KeyRound className="h-3.5 w-3.5" aria-hidden />}
            {isSaving ? t(profileKey('actions.saving')) : t(profileKey('actions.changePassword'))}
          </AppButton>
        </>
      )}
    >
      <div>
        <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>
          {t(profileKey('modals.changePasswordIntro'))}
        </p>

        <div className="mt-3 flex flex-col gap-[2px]">
          <FieldLabel>{t(profileKey('fields.currentPassword'))}</FieldLabel>
          <UiPasswordInput
            size="md"
            autoFocus
            value={currentPassword}
            onChange={(e) => onCurrentPasswordChange(e.target.value)}
            ariaLabel={t(profileKey('fields.currentPassword'))}
          />
        </div>

        <div className="mt-[20px] space-y-3">
          <div className="flex flex-col gap-[2px]">
            <FieldLabel>{t(profileKey('fields.newPassword'))}</FieldLabel>
            <UiPasswordInput
              size="md"
              value={newPassword}
              onChange={(e) => onNewPasswordChange(e.target.value)}
              ariaLabel={t(profileKey('fields.newPassword'))}
            />
          </div>

          <div className="flex flex-col gap-[2px]">
            <FieldLabel>{t(profileKey('fields.confirmNewPassword'))}</FieldLabel>
            <UiPasswordInput
              size="md"
              value={confirmPassword}
              onChange={(e) => onConfirmPasswordChange(e.target.value)}
              ariaLabel={t(profileKey('fields.confirmNewPassword'))}
            />
            {passwordsDiffer ? (
              <p className="ps-[4px] text-xs text-rose-600">{t(authPublicKey('passwordsDoNotMatch'))}</p>
            ) : null}
          </div>

          <PasswordStrengthHints password={newPassword} minLength={minLength} />
        </div>

        {error ? <p role="alert" className="mt-3 text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
      </div>
    </CreateEditModalShell>
  );
};

type ProfileDeleteAccountModalProps = {
  open: boolean;
  error: string | null;
  isSaving: boolean;
  password: string;
  acknowledged: boolean;
  onPasswordChange: (value: string) => void;
  onAcknowledgedChange: (value: boolean) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const ProfileDeleteAccountModal: React.FC<ProfileDeleteAccountModalProps> = ({
  open,
  error,
  isSaving,
  password,
  acknowledged,
  onPasswordChange,
  onAcknowledgedChange,
  onClose,
  onSubmit,
}) => {
  const t = useCultureT();
  if (!open) return null;

  return (
    <ConfirmDialogShell
      size="md"
      backdropClassName="z-[170]"
      title={t(profileKey('modals.deleteAccount'))}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onClose}
      onConfirm={onSubmit}
      confirmLabel={t(profileKey('actions.deleteMyAccount'))}
      confirmDisabled={!acknowledged || !password}
      isConfirming={isSaving}
      confirmingLabel={t(profileKey('actions.deleting'))}
      error={error}
    >
      <div className="flex flex-col gap-4">
        <DestructiveConfirmBody
          question={t(profileKey('modals.deleteAccountQuestion'))}
          extra={(
            <div className={`flex flex-col gap-2 text-xs ${TEXT_SECONDARY_CLASS}`}>
              <p className="text-start">
                {t(profileKey('modals.deleteAccountBody1'))}
              </p>
              <p className="text-start">
                {t(profileKey('modals.deleteAccountBody2'))}
              </p>
            </div>
          )}
        />

        <UiCheckboxChoice
          checked={acknowledged}
          onChange={onAcknowledgedChange}
          className={`text-xs ${TEXT_DEFAULT_CLASS}`}
        >
          {t(profileKey('modals.deleteAccountAck'))}
        </UiCheckboxChoice>

        <div className="flex flex-col gap-[2px]">
          <FieldLabel>{t(profileKey('fields.confirmWithPassword'))}</FieldLabel>
          <UiPasswordInput
            size="sm"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder={t(profileKey('modals.passwordPlaceholder'))}
            ariaLabel={t(profileKey('fields.confirmWithPassword'))}
          />
        </div>
      </div>
    </ConfirmDialogShell>
  );
};
