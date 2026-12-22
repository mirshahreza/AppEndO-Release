import React, { useEffect, useState } from 'react';
import { Loader2, Save, SlidersHorizontal, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AttributeValuesForm } from '../../../shared/attributes/AttributeValuesForm';
import {
  attributeValuesToFormState,
  useRoleAttributesQuery,
} from '../../../shared/api/queries/attributeValues';
import { AppButton, CreateEditModalShell, FormSection, QueryErrorPanel } from '../../../shared/ui';
import { TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import type { RoleRecord } from '../types';

type RoleAttributesModalProps = {
  open: boolean;
  role: RoleRecord | null;
  editError: string | null;
  isSaving: boolean;
  valuesBySettingsAttributeId: Record<number, unknown>;
  onValuesChange: (values: Record<number, unknown>) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const RoleAttributesModal: React.FC<RoleAttributesModalProps> = ({
  open,
  role,
  editError,
  isSaving,
  valuesBySettingsAttributeId,
  onValuesChange,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();
  const roleId = role?.id ?? null;
  const attributesQuery = useRoleAttributesQuery(roleId, open);
  const [initializedForRoleId, setInitializedForRoleId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !role || !attributesQuery.data?.items) return;
    if (initializedForRoleId === role.id) return;
    onValuesChange(attributeValuesToFormState(attributesQuery.data.items));
    setInitializedForRoleId(role.id);
  }, [open, role, attributesQuery.data?.items, initializedForRoleId, onValuesChange]);

  useEffect(() => {
    if (!open) {
      setInitializedForRoleId(null);
    }
  }, [open]);

  if (!open || !role) return null;

  const title = t('roles.attributes.title');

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
      subtitle={<bdi className={`text-xs font-semibold ${TEXT_STRONG_CLASS}`}>{role.name}</bdi>}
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
      <div className="flex flex-col gap-3">
        {editError ? (
          <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{editError}</bdi></p>
        ) : null}

        {attributesQuery.isLoading ? (
          <p role="status" className={`flex items-center gap-2 text-xs ${TEXT_MUTED_CLASS}`}>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            {t('users.attributes.loading')}
          </p>
        ) : attributesQuery.isError ? (
          <QueryErrorPanel
            message={t('roles.attributes.loadFailed')}
            onRetry={() => { void attributesQuery.refetch(); }}
            isRetrying={attributesQuery.isFetching}
          />
        ) : (
          <FormSection
            title={t('profile.sections.attributes')}
            hint={t('roles.attributes.hint')}
          >
            <AttributeValuesForm
              items={attributesQuery.data?.items ?? []}
              valuesBySettingsAttributeId={valuesBySettingsAttributeId}
              onValueChange={handleValueChange}
              disabled={isSaving}
            />
          </FormSection>
        )}
      </div>
    </CreateEditModalShell>
  );
};
