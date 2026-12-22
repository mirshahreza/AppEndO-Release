import React, { useEffect, useState } from 'react';
import { Eraser } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  ConfirmDialogShell,
  DestructiveConfirmBody,
  UiInput,
} from '../../../shared/ui';
import type { DataStudioExplorerObjectRow } from '../types';

type TruncateTableDialogProps = {
  target: DataStudioExplorerObjectRow | null;
  isSubmitting: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export const TruncateTableDialog: React.FC<TruncateTableDialogProps> = ({
  target,
  isSubmitting,
  error = null,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  const [confirmName, setConfirmName] = useState('');

  useEffect(() => {
    setConfirmName('');
  }, [target?.id]);

  if (!target) {
    return null;
  }

  const nameMatches = confirmName.trim() === target.name;
  const canConfirm = nameMatches && !isSubmitting;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.truncate.title')}
      icon={<Eraser className="h-4 w-4" />}
      confirmIntent="destructive"
      closeOnEscape={!isSubmitting}
      onClose={isSubmitting ? () => undefined : onCancel}
      onBackdropClick={isSubmitting ? () => undefined : onCancel}
      error={error}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.truncate.title')}
      confirmIcon={<Eraser className="h-3.5 w-3.5" />}
      confirmDisabled={!canConfirm}
      isConfirming={isSubmitting}
      confirmingLabel={t('confirmDelete.truncate.busy')}
    >
      <div className="flex flex-col gap-4">
        <DestructiveConfirmBody
          question={t('confirmDelete.truncate.question')}
          warning={t('confirmDelete.truncate.warning')}
          entityName={target.name}
        />

        <div className="space-y-[2px]">
          <label className="block ps-[4px] text-xs font-semibold text-slate-600">
            {t('confirmDelete.typeTableName')}
          </label>
          <UiInput
            size="sm"
            aiAssist={false}
            autoDir={false}
            value={confirmName}
            onChange={(event) => setConfirmName(event.target.value)}
            placeholder={target.name}
            ariaLabel={t('confirmDelete.typeTableName')}
            className="font-mono"
            disabled={isSubmitting}
          />
          <p className="ps-[4px] text-xs text-slate-600">{t('confirmDelete.nameMustMatch')}</p>
        </div>
      </div>
    </ConfirmDialogShell>
  );
};
