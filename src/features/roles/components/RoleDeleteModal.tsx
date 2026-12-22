import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';
import type { RoleRecord } from '../types';

type RoleDeleteModalProps = {
  role: RoleRecord | null;
  deleteError: string | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const RoleDeleteModal: React.FC<RoleDeleteModalProps> = ({
  role,
  deleteError,
  isDeleting,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  if (!role) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.role.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      closeOnEscape={!isDeleting}
      error={deleteError}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.role.title')}
      isConfirming={isDeleting}
      confirmingLabel={t('actions.deleting')}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.role.question')}
        entityName={role.name}
        entityDetail={`#${role.id}${role.note?.trim() ? ` · ${role.note.trim()}` : ''}`}
      />
    </ConfirmDialogShell>
  );
};
