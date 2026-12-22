import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../../shared/ui';
import type { AiModelPublicEntry } from '../../../../shared/api/contracts/ai/types';

type AiModelDeleteModalProps = {
  model: AiModelPublicEntry | null;
  deleteError: string | null;
  isDeleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const AiModelDeleteModal: React.FC<AiModelDeleteModalProps> = ({
  model,
  deleteError,
  isDeleting = false,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  if (!model) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.aiModel.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.aiModel.title')}
      confirmingLabel={t('actions.deleting')}
      isConfirming={isDeleting}
      error={deleteError}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.aiModel.question')}
        entityName={model.modelId}
      />
    </ConfirmDialogShell>
  );
};
