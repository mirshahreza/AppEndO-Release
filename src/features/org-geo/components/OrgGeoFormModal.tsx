import React from 'react';
import { Loader2, MapPin, Network, Plus, Save, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { AppButton, CreateEditModalShell, RECORD_FORM_DOCKED_DIALOG_CHROME } from '../../../shared/ui';
import { BaseInfoFormFields } from '../../../shared/ui/BaseInfoFormFields';
import type { ScopedBaseInfoTreeModel } from '../hooks/useScopedBaseInfoTree';
import type { OrgGeoWorkspaceConfig } from '../lib/orgGeoWorkspaceConfig';

type OrgGeoFormModalProps = {
  page: ScopedBaseInfoTreeModel;
  dimensionKey: OrgGeoWorkspaceConfig['dimensionKey'];
};

export const OrgGeoFormModal: React.FC<OrgGeoFormModalProps> = ({ page, dimensionKey }) => {
  const t = useOptionalCultureT();
  if (!page.isModalOpen) return null;

  const titleMissing = page.saveError === t('baseInfo.validation.titleRequired');
  const isPlace = dimensionKey === 'geo';
  const title = page.isCreateMode
    ? t(isPlace ? 'orgGeo.form.createPlace' : 'orgGeo.form.createOrganization')
    : interpolateOperationsTemplate(
      t(isPlace ? 'orgGeo.form.editPlace' : 'orgGeo.form.editOrganization'),
      { id: String(page.editingId ?? '') },
    );

  return (
    <CreateEditModalShell
      size="5xl"
      title={title}
      icon={isPlace ? <MapPin /> : <Network />}
      onClose={page.isSaving ? () => undefined : page.closeModal}
      {...RECORD_FORM_DOCKED_DIALOG_CHROME}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={page.closeModal} disabled={page.isSaving}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            onClick={page.isCreateMode ? page.submitCreate : page.submitEdit}
            disabled={page.isSaving}
          >
            {page.isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : page.isCreateMode ? <Plus className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {t(page.isSaving ? 'actions.saving' : page.isCreateMode ? 'actions.create' : 'actions.save')}
          </AppButton>
        </>
      )}
    >
      <BaseInfoFormFields
        form={page.editForm}
        onFormChange={page.setEditForm}
        isCreateMode={page.isCreateMode}
        parentDisplayValue={page.parentDisplayValue}
        titleFieldError={titleMissing ? page.saveError : null}
        formError={titleMissing ? null : page.saveError}
      />
    </CreateEditModalShell>
  );
};
