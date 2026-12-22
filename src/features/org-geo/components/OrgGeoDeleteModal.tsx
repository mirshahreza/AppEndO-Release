import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';
import type { ScopedBaseInfoTreeModel } from '../hooks/useScopedBaseInfoTree';

type OrgGeoDeleteModalProps = {
  page: ScopedBaseInfoTreeModel;
};

export const OrgGeoDeleteModal: React.FC<OrgGeoDeleteModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.deleteTarget) return null;

  const entityLabel = page.deleteTarget.label || page.deleteTarget.title || page.deleteTarget.title_en || '-';

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.orgGeoNode.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={page.closeDeleteModal}
      closeOnEscape={!page.isDeleting}
      error={page.saveError}
      onConfirm={() => void page.submitDelete()}
      confirmLabel={t('confirmDelete.orgGeoNode.title')}
      isConfirming={page.isDeleting}
      confirmingLabel={t('actions.deleting')}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.orgGeoNode.question')}
        entityName={`${page.deleteTarget.id} - ${entityLabel}`}
      />
    </ConfirmDialogShell>
  );
};
