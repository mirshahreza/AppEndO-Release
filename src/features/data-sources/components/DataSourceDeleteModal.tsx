import React from 'react';
import { Trash2 } from 'lucide-react';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import { useCultureT } from '../../../core/culture/CultureContext';

type DataSourceDeleteModalProps = {
  target: DataSourceRecord;
  isDeleting?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export const DataSourceDeleteModal: React.FC<DataSourceDeleteModalProps> = ({
  target,
  isDeleting = false,
  error = null,
  onCancel,
  onConfirm,
}) => {
  const t = useCultureT();
  return (
  <ConfirmDialogShell
    size="md"
    title={t('dataSources.delete.title')}
    icon={<Trash2 className="h-4 w-4" />}
    onClose={onCancel}
    onConfirm={onConfirm}
    confirmLabel={t('dataSources.delete.title')}
    confirmingLabel={t('actions.deleting')}
    isConfirming={isDeleting}
    error={error}
  >
    <DestructiveConfirmBody
      question={t('dataSources.delete.question')}
      entityName={target.name}
    />
  </ConfirmDialogShell>
  );
};
