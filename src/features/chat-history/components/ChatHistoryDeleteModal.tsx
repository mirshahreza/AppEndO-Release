import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';

type ChatHistoryDeleteModalProps = {
  deleteId: number | null;
  sessionTitle?: string | null;
  deleteError: string | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const ChatHistoryDeleteModal: React.FC<ChatHistoryDeleteModalProps> = ({
  deleteId,
  sessionTitle,
  deleteError,
  isDeleting,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  if (deleteId === null) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.chatSession.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.chatSession.title')}
      isConfirming={isDeleting}
      confirmingLabel={t('actions.deleting')}
      cancelDisabled={isDeleting}
      confirmDisabled={isDeleting}
      error={deleteError}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.chatSession.question')}
        entityName={sessionTitle?.trim() || `#${deleteId}`}
        entityDetail={sessionTitle?.trim() ? `#${deleteId}` : undefined}
      />
    </ConfirmDialogShell>
  );
};
