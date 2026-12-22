import React from 'react';
import { ListTree, Loader2, Plus, Save, X } from 'lucide-react';
import { AppButton, CreateEditModalShell, QueryErrorPanel, RECORD_FORM_DOCKED_DIALOG_CHROME } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { BaseInfoPageModel } from '../hooks/useBaseInfoPage';
import { BaseInfoFormFields } from '../../../shared/ui/BaseInfoFormFields';

type BaseInfoFormModalProps = {
  page: BaseInfoPageModel;
};

export const BaseInfoFormModal: React.FC<BaseInfoFormModalProps> = ({ page }) => {
  const t = useCultureT();

  if (!page.isModalOpen) {
    return null;
  }

  const pathSubtitle = !page.isCreateMode && page.titlePathDisplayValue?.trim()
    ? page.titlePathDisplayValue.trim()
    : null;

  const titleRequiredMessage = t('baseInfo.validation.canonicalTitleRequired');
  const titleFieldError = page.saveError === titleRequiredMessage ? page.saveError : null;

  const modalTitle = page.isCreateMode
    ? t('baseInfo.modal.createTitle')
    : t('baseInfo.modal.editTitle').replace('{id}', page.editingId ?? '');

  return (
    <CreateEditModalShell
      size="5xl"
      title={modalTitle}
      icon={<ListTree />}
      subtitle={pathSubtitle}
      subtitleTone="muted"
      onClose={page.isSaving ? () => undefined : page.closeModal}
      {...RECORD_FORM_DOCKED_DIALOG_CHROME}
      shellClassName={page.editDetailFailed ? undefined : RECORD_FORM_DOCKED_DIALOG_CHROME.shellClassName}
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
            disabled={page.isSaving || page.isEditDetailLoading || page.editDetailFailed}
          >
            {page.isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : page.isCreateMode ? (
              <Plus className="h-3.5 w-3.5" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {page.isSaving ? t('actions.saving') : page.isCreateMode ? t('actions.create') : t('actions.save')}
          </AppButton>
        </>
      )}
    >
      {page.editDetailFailed ? (
        <QueryErrorPanel
          message={t('baseInfo.modal.loadFailed')}
          onRetry={page.retryEditDetail}
          isRetrying={page.isEditDetailLoading}
        />
      ) : (
        <BaseInfoFormFields
          form={page.editForm}
          onFormChange={page.setEditForm}
          isCreateMode={page.isCreateMode}
          parentDisplayValue={page.parentDisplayValue}
          titleFieldError={titleFieldError}
          formError={titleFieldError ? null : page.saveError}
        />
      )}
    </CreateEditModalShell>
  );
};
