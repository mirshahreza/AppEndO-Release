import React, { useEffect, useMemo, useState } from 'react';
import { Plus, X, type LucideIcon } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiInput,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { sanitizeEdgeColumnNameInput, validateEdgeColumnName } from '../lib/edgeModelColumnUtils';
import { DialogHeaderTitle } from './DialogParts';

type EdgeModelColumnNamePromptDialogProps = {
  open: boolean;
  icon: LucideIcon;
  title: string;
  subtitle: string;
  fieldLabel: string;
  placeholder: string;
  /** Sample base name used for the column preview before the user types. */
  exampleName: string;
  confirmLabel: string;
  buildPreviewNames: (name: string) => readonly string[];
  onClose: () => void;
  onSubmit: (name: string) => void;
};

export const EdgeModelColumnNamePromptDialog: React.FC<EdgeModelColumnNamePromptDialogProps> = ({
  open,
  icon,
  title,
  subtitle,
  fieldLabel,
  placeholder,
  exampleName,
  confirmLabel,
  buildPreviewNames,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();
  const [name, setName] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }

    setName('');
  }, [open]);

  const trimmedName = name.trim();
  const validationMessage = trimmedName && validateEdgeColumnName(trimmedName)
    ? t('dataStudio.columnPreset.nameRule')
    : null;
  const nameInvalid = Boolean(validationMessage);
  const hasLivePreviewName = Boolean(trimmedName) && !nameInvalid;
  const previewBaseName = hasLivePreviewName ? trimmedName : exampleName;
  const previewNames = useMemo(
    () => [...buildPreviewNames(previewBaseName)],
    [buildPreviewNames, previewBaseName],
  );

  if (!open) {
    return null;
  }

  const canSubmit = Boolean(trimmedName) && !nameInvalid;

  const handleSubmit = () => {
    if (canSubmit) {
      onSubmit(trimmedName);
    }
  };

  return (
    <CreateEditModalShell
      size="lg"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={icon} title={title} />}
      subtitle={subtitle}
      bodyClassName="flex w-full min-w-0 flex-col gap-3"
      // Above Edge Model designer floating panels (base z-index 120+).
      backdropClassName="!z-[1000]"
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={!canSubmit} onClick={handleSubmit}>
            <Plus className="h-3.5 w-3.5" />
            {confirmLabel}
          </AppButton>
        </>
      )}
    >
      <FormField
        label={fieldLabel}
        required
        className="w-full min-w-0"
        hint={t('dataStudio.columnPreset.nameRule')}
        invalid={nameInvalid}
        error={validationMessage}
      >
        <UiInput
          id="edge-model-column-name-prompt"
          size="sm"
          aiAssist={false}
          autoDir={false}
          dir="ltr"
          className="block w-full min-w-0"
          value={name}
          autoFocus
          ariaLabel={fieldLabel}
          placeholder={placeholder}
          onChange={(event) => setName(sanitizeEdgeColumnNameInput(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && canSubmit) {
              event.preventDefault();
              handleSubmit();
            }
          }}
        />
      </FormField>
      <div className="w-full min-w-0">
        <p className={cn('text-xs font-semibold', TEXT_DEFAULT_CLASS)}>
          {t('dataStudio.columnPreset.preview')}
        </p>
        <ul
          className={cn(
            'mt-1 min-h-[5.5rem] space-y-1 font-mono text-xs',
            hasLivePreviewName ? TEXT_DEFAULT_CLASS : TEXT_MUTED_CLASS,
          )}
        >
          {previewNames.map((previewName) => (
            <li key={previewName}><bdi>{previewName}</bdi></li>
          ))}
        </ul>
      </div>
    </CreateEditModalShell>
  );
};
