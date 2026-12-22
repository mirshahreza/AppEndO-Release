import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { ConfirmDialogShell, FormField, UiInput } from '../../../shared/ui';

type RecordPolicyNameDialogProps = {
  open: boolean;
  isSaving?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (name: string) => void;
};

export const RecordPolicyNameDialog: React.FC<RecordPolicyNameDialogProps> = ({
  open,
  isSaving = false,
  error,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();
  const [name, setName] = useState('');

  useEffect(() => {
    if (open) {
      setName('');
    }
  }, [open]);

  return (
    <ConfirmDialogShell
      open={open}
      title={t('recordPolicy.create.title')}
      size="md"
      onClose={onClose}
      onConfirm={() => onSubmit(name.trim())}
      confirmIntent="primary"
      initialFocus="none"
      confirmLabel={t('actions.create')}
      confirmIcon={<Plus className="h-3.5 w-3.5" />}
      isConfirming={isSaving}
      confirmingLabel={t('recordPolicy.create.busy')}
      confirmDisabled={!name.trim()}
      error={error}
      bodyClassName="w-full min-w-0"
    >
      <FormField label={t('recordPolicy.create.nameLabel')} className="w-full min-w-0" required>
        <UiInput
          className="block w-full min-w-0"
          autoFocus
          disabled={isSaving}
          value={name}
          placeholder={t('recordPolicy.create.namePlaceholder')}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && name.trim() && !isSaving) {
              event.preventDefault();
              onSubmit(name.trim());
            }
          }}
        />
      </FormField>
    </ConfirmDialogShell>
  );
};
