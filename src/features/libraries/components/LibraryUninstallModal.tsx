import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';

type LibraryUninstallModalProps = {
  name: string | null;
  error: string | null;
  isUninstalling: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export const LibraryUninstallModal: React.FC<LibraryUninstallModalProps> = ({
  name,
  error,
  isUninstalling,
  onClose,
  onConfirm,
}) => {
  const t = useOptionalCultureT();

  return (
    <ConfirmDialogShell
      open={Boolean(name)}
      size="md"
      title={t('libraries.uninstall.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onClose}
      onConfirm={onConfirm}
      confirmLabel={t('libraries.uninstall.title')}
      isConfirming={isUninstalling}
      confirmingLabel={t('libraries.uninstall.busy')}
      error={error}
    >
      <DestructiveConfirmBody
        question={t('libraries.uninstall.question')}
        warning={t('libraries.uninstall.warning')}
        entityName={name}
      />
    </ConfirmDialogShell>
  );
};
