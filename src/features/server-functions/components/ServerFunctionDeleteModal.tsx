import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';
import type { ServerFunctionItem } from '../../../shared/api/contracts/server-functions/types';

type ServerFunctionDeleteModalProps = {
  target: ServerFunctionItem | null;
  deleteError?: string | null;
  isDeleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const ServerFunctionDeleteModal: React.FC<ServerFunctionDeleteModalProps> = ({
  target,
  deleteError,
  isDeleting = false,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  if (!target) {
    return null;
  }

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.serverFunction.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.serverFunction.title')}
      confirmingLabel={t('actions.deleting')}
      error={deleteError}
      isConfirming={isDeleting}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.serverFunction.question')}
        entityName={target.name}
        entityDetail={target.path}
      />
    </ConfirmDialogShell>
  );
};
