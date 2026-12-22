import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../../shared/ui';
import type { AiMcpServerPublicConfig } from '../../../../shared/api/contracts/ai/types';

type McpServerDeleteModalProps = {
  server: AiMcpServerPublicConfig | null;
  deleteError: string | null;
  isDeleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const McpServerDeleteModal: React.FC<McpServerDeleteModalProps> = ({
  server,
  deleteError,
  isDeleting = false,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  if (!server) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.mcpServer.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.mcpServer.title')}
      confirmingLabel={t('actions.deleting')}
      isConfirming={isDeleting}
      error={deleteError}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.mcpServer.question')}
        entityName={server.label}
      />
    </ConfirmDialogShell>
  );
};
