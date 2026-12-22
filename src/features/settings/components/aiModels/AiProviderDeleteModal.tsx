import React from 'react';
import { Trash2 } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { getAiProviderLabel } from '../../../../shared/api/contracts/ai/constants';
import type { AiProviderKind } from '../../../../shared/api/contracts/ai/types';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';

export type AiProviderDeleteTarget = {
  provider: AiProviderKind;
  providerLabel?: string;
  modelCount: number;
};

type AiProviderDeleteModalProps = {
  target: AiProviderDeleteTarget | null;
  deleteError: string | null;
  isDeleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const AiProviderDeleteModal: React.FC<AiProviderDeleteModalProps> = ({
  target,
  deleteError,
  isDeleting = false,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  if (!target) return null;

  const providerName = getAiProviderLabel(target.provider, target.providerLabel);
  const modelNote = target.modelCount === 1
    ? t('confirmDelete.aiProvider.oneModel')
    : t('confirmDelete.aiProvider.models').replace('{count}', target.modelCount.toLocaleString(locale));

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.aiProvider.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.aiProvider.title')}
      confirmingLabel={t('actions.deleting')}
      isConfirming={isDeleting}
      error={deleteError}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.aiProvider.question')}
        entityName={providerName}
        extra={target.modelCount > 0 ? <p className={`text-start text-xs ${TEXT_SECONDARY_CLASS}`}>{modelNote}</p> : null}
      />
    </ConfirmDialogShell>
  );
};
