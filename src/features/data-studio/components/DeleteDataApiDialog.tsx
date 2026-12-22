import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { EdgeApiDefinition } from '../../../shared/api/contracts/data-api';
import {
  ConfirmDialogShell,
  DestructiveConfirmBody,
} from '../../../shared/ui';

type DeleteDataApiDialogProps = {
  target: EdgeApiDefinition | null;
  error: string | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const DeleteDataApiDialog: React.FC<DeleteDataApiDialogProps> = ({
  target,
  error,
  isSubmitting,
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
      title={t('confirmDelete.dataApi.title')}
      icon={<Trash2 className="h-4 w-4" />}
      confirmIntent="destructive"
      closeOnEscape={!isSubmitting}
      onClose={isSubmitting ? () => undefined : onCancel}
      onBackdropClick={isSubmitting ? () => undefined : onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.dataApi.title')}
      error={error}
      isConfirming={isSubmitting}
      confirmingLabel={t('actions.deleting')}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.dataApi.question')}
        warning={t('confirmDelete.dataApi.warning')}
        entityName={target.label}
        entityDetail={`${target.key} · ${target.basePath}`}
      />
    </ConfirmDialogShell>
  );
};
