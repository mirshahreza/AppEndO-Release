import React, { useEffect, useState } from 'react';
import { Loader2, Save, SlidersHorizontal, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { profileKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { AttributeValuesForm } from '../../../shared/attributes/AttributeValuesForm';
import type { UserRecord } from '../../../shared/api/queries/users';
import {
  attributeValuesToFormState,
  useUserAttributesQuery,
  useUserSessionPreviewQuery,
} from '../../../shared/api/queries/attributeValues';
import { AppButton, CreateEditModalShell, QueryErrorPanel } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { USER_FORM_FIELD_LABEL_CLASS, UserFormSection } from './userFormLayout';

export type UserAttributesModalProps = {
  open: boolean;
  editingUser: UserRecord | null;
  editError: string | null;
  isSaving: boolean;
  valuesBySettingsAttributeId: Record<number, unknown>;
  onValuesChange: (values: Record<number, unknown>) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const UserAttributesModal: React.FC<UserAttributesModalProps> = ({
  open,
  editingUser,
  editError,
  isSaving,
  valuesBySettingsAttributeId,
  onValuesChange,
  onClose,
  onSubmit,
}) => {
  const t = useCultureT();
  const userId = editingUser?.id ?? null;
  const attributesQuery = useUserAttributesQuery(userId, open);
  const sessionPreviewQuery = useUserSessionPreviewQuery(userId, open);
  const [initializedForUserId, setInitializedForUserId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !editingUser || !attributesQuery.data?.items) return;
    if (initializedForUserId === editingUser.id) return;
    onValuesChange(attributeValuesToFormState(attributesQuery.data.items));
    setInitializedForUserId(editingUser.id);
  }, [open, editingUser, attributesQuery.data?.items, initializedForUserId, onValuesChange]);

  useEffect(() => {
    if (!open) {
      setInitializedForUserId(null);
    }
  }, [open]);

  if (!open || !editingUser) return null;

  const title = t('users.modal.editAttributes');

  const handleValueChange = (settingsAttributeId: number, value: unknown) => {
    onValuesChange({ ...valuesBySettingsAttributeId, [settingsAttributeId]: value });
  };

  return (
    <CreateEditModalShell
      size="2xl"
      title={(
        <span className="inline-flex min-w-0 items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          {title}
        </span>
      )}
      ariaLabel={title}
      subtitle={(
        <bdi className={`text-xs font-semibold ${TEXT_STRONG_CLASS}`}>
          {`${editingUser.email ?? editingUser.username} · #${editingUser.id}`}
        </bdi>
      )}
      onClose={onClose}
      closeOnEscape={!isSaving}
      showCloseButton={!isSaving}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            onClick={onSubmit}
            disabled={isSaving || attributesQuery.isLoading || attributesQuery.isError}
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {isSaving ? t('actions.saving') : t('actions.save')}
          </AppButton>
        </>
      )}
    >
      {editError ? (
        <p role="alert" className="mb-3 text-xs font-semibold text-rose-600"><bdi>{editError}</bdi></p>
      ) : null}

      {attributesQuery.isLoading ? (
        <p role="status" className={`flex items-center gap-2 text-xs ${TEXT_MUTED_CLASS}`}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          {t('users.attributes.loading')}
        </p>
      ) : attributesQuery.isError ? (
        <QueryErrorPanel
          message={t('users.attributes.loadFailed')}
          onRetry={() => { void attributesQuery.refetch(); }}
          isRetrying={attributesQuery.isFetching}
        />
      ) : (
        <>
          <UserFormSection title={t(profileKey('sections.attributes'))}>
            <AttributeValuesForm
              items={attributesQuery.data?.items ?? []}
              valuesBySettingsAttributeId={valuesBySettingsAttributeId}
              onValueChange={handleValueChange}
              disabled={isSaving}
            />
          </UserFormSection>

          <UserFormSection title={t('users.modal.sessionPreview')} divided>
            {sessionPreviewQuery.isLoading ? (
              <p className={`ps-[4px] text-xs ${TEXT_MUTED_CLASS}`}>{t('users.attributes.sessionResolving')}</p>
            ) : sessionPreviewQuery.isError ? (
              <p className="text-xs text-rose-600 ps-[4px]">{t('users.attributes.sessionLoadFailed')}</p>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                <div className="flex flex-col gap-[2px]">
                  <p className={USER_FORM_FIELD_LABEL_CLASS}>{t('users.attributes.clientContext')}</p>
                  <pre
                    dir="ltr"
                    className={`max-h-28 overflow-auto rounded-md border p-2.5 font-mono text-xs ${BORDER_DEFAULT_CLASS} ${TEXT_DEFAULT_CLASS}`}
                  >
                    {JSON.stringify(sessionPreviewQuery.data?.clientContext ?? {}, null, 2)}
                  </pre>
                </div>
                <div className="flex flex-col gap-[2px]">
                  <p className={USER_FORM_FIELD_LABEL_CLASS}>{t('users.attributes.serverContext')}</p>
                  <pre
                    dir="ltr"
                    className={`max-h-28 overflow-auto rounded-md border p-2.5 font-mono text-xs ${BORDER_DEFAULT_CLASS} ${TEXT_DEFAULT_CLASS}`}
                  >
                    {JSON.stringify(sessionPreviewQuery.data?.serverContext ?? {}, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </UserFormSection>
        </>
      )}
    </CreateEditModalShell>
  );
};
