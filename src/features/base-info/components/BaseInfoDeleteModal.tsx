import React from 'react';
import { Trash2 } from 'lucide-react';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';
import { useCulture, useCultureT } from '../../../core/culture/CultureContext';
import type { BaseInfoPageModel } from '../hooks/useBaseInfoPage';
import { resolveBaseInfoNodeDisplayLabel } from '../lib/resolveBaseInfoNodeDisplayLabel';

type BaseInfoDeleteModalProps = {
  page: BaseInfoPageModel;
};

export const BaseInfoDeleteModal: React.FC<BaseInfoDeleteModalProps> = ({ page }) => {
  const t = useCultureT();
  const { cultureId } = useCulture();

  if (!page.deleteTarget) {
    return null;
  }

  const entityLabel = resolveBaseInfoNodeDisplayLabel(t, page.deleteTarget, cultureId);

  return (
    <ConfirmDialogShell
      size="md"
      title={t('baseInfo.modal.deleteTitle')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={page.closeDeleteModal}
      onConfirm={() => { void page.submitDelete(); }}
      confirmLabel={t('baseInfo.modal.deleteTitle')}
      confirmingLabel={t('baseInfo.modal.deleting')}
      isConfirming={page.isDeleting}
      error={page.saveError}
    >
      <DestructiveConfirmBody
        question={t('baseInfo.modal.deleteQuestion')}
        entityName={entityLabel}
        entityDetail={page.deleteTarget.id}
      />
    </ConfirmDialogShell>
  );
};
