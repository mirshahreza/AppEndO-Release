import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  isBuiltInComponentAlonePortal,
  isBuiltInHomePortal,
  isBuiltInStudioPortal,
} from '../../../shared/api/contracts/platform/experienceManifest';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../shared/ui';

type PortalDeleteConfirmModalProps = {
  segment: string | null;
  deleteError: string | null;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export const PortalDeleteConfirmModal: React.FC<PortalDeleteConfirmModalProps> = ({
  segment,
  deleteError,
  isDeleting,
  onClose,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  if (!segment) {
    return null;
  }

  const isBuiltIn = isBuiltInHomePortal({ segment })
    || isBuiltInStudioPortal({ segment })
    || isBuiltInComponentAlonePortal({ segment });

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.application.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onClose}
      closeOnEscape={!isDeleting}
      error={deleteError}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.application.title')}
      confirmDisabled={isBuiltIn}
      isConfirming={isDeleting}
      confirmingLabel={t('actions.deleting')}
    >
      <DestructiveConfirmBody
        question={t(isBuiltIn ? 'confirmDelete.application.builtIn' : 'confirmDelete.application.question')}
        warning={isBuiltIn ? null : undefined}
        entityName={segment}
      />
    </ConfirmDialogShell>
  );
};
