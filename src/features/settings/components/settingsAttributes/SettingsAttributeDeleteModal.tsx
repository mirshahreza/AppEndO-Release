import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../../shared/ui';

type SettingsAttributeDeleteModalProps = {
  deleteId: number | null;
  attributeName?: string | null;
  deleteError: string | null;
  isDeleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const SettingsAttributeDeleteModal: React.FC<SettingsAttributeDeleteModalProps> = ({
  deleteId,
  attributeName,
  deleteError,
  isDeleting = false,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  if (deleteId === null) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.settingsAttribute.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.settingsAttribute.title')}
      confirmingLabel={t('actions.deleting')}
      isConfirming={isDeleting}
      error={deleteError}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.settingsAttribute.question')}
        entityName={attributeName?.trim() || `#${deleteId}`}
        entityDetail={attributeName?.trim() ? `#${deleteId}` : undefined}
      />
    </ConfirmDialogShell>
  );
};
