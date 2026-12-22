import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Plus, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { AppButton, CreateEditModalShell, FormField, UiInput } from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import {
  sanitizeSchemaObjectNameInput,
  validateSchemaObjectName,
} from '../../../shared/lib/schemaObjectName';
import type { DataStudioExplorerObjectKind } from '../types';
import { DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS } from '../lib/explorerObjectKinds';
import { usesSqlEditorForCreate } from '../lib/schemaObjectSqlTemplates';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';

type CreateSchemaObjectDialogProps = {
  open: boolean;
  objectKind: DataStudioExplorerObjectKind;
  dataSourceName: string | null;
  isSubmitting: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (objectName: string) => void;
};

/** The typing filter already blocks other characters, so only length and the reserved prefix are left. */
const resolveNameErrorKey = (name: string): string | null => {
  if (!name || !validateSchemaObjectName(name)) {
    return null;
  }
  return name.startsWith('base_') ? 'dataStudio.create.nameReserved' : 'dataStudio.create.nameRule';
};

export const CreateSchemaObjectDialog: React.FC<CreateSchemaObjectDialogProps> = ({
  open,
  objectKind,
  dataSourceName,
  isSubmitting,
  error = null,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();
  const [objectName, setObjectName] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }

    setObjectName('');
  }, [open, objectKind]);

  if (!open) {
    return null;
  }

  const kindLabel = t(DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS[objectKind]);
  const opensSqlEditor = usesSqlEditorForCreate(objectKind);
  const trimmedName = objectName.trim();
  const nameErrorKey = resolveNameErrorKey(trimmedName);
  const canSubmit = Boolean(trimmedName) && !nameErrorKey && !isSubmitting;
  const title = t('dataStudio.create.label');
  const SubmitIcon = opensSqlEditor ? ArrowRight : Plus;

  const handleSubmit = () => {
    if (canSubmit) {
      onSubmit(trimmedName);
    }
  };

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Plus} title={title} />}
      subtitle={(
        <span>
          {kindLabel}
          {dataSourceName ? <> · <bdi>{dataSourceName}</bdi></> : null}
        </span>
      )}
      bodyClassName="flex flex-col gap-3"
      showCloseButton={!isSubmitting}
      closeOnEscape={!isSubmitting}
      onClose={isSubmitting ? ignoreClose : onClose}
      onBackdropClick={isSubmitting ? ignoreClose : onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isSubmitting} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={!canSubmit} onClick={handleSubmit}>
            {isSubmitting
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <SubmitIcon className={cn('h-3.5 w-3.5', opensSqlEditor && 'rtl:rotate-180')} />}
            {isSubmitting
              ? t('dataStudio.create.creating')
              : t(opensSqlEditor ? 'dataStudio.create.continue' : 'actions.create')}
          </AppButton>
        </>
      )}
    >
      <FormField
        label={t('dataStudio.create.nameLabel')}
        required
        hint={t('dataStudio.create.nameRule')}
        invalid={Boolean(nameErrorKey)}
        error={nameErrorKey ? t(nameErrorKey) : null}
      >
        <UiInput
          id="create-schema-object-name"
          size="sm"
          aiAssist={false}
          autoDir={false}
          dir="ltr"
          value={objectName}
          autoFocus
          disabled={isSubmitting}
          ariaLabel={t('dataStudio.create.nameLabel')}
          placeholder={t('dataStudio.create.namePlaceholder')}
          onChange={(event) => setObjectName(sanitizeSchemaObjectNameInput(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && canSubmit) {
              event.preventDefault();
              handleSubmit();
            }
          }}
        />
      </FormField>
      {opensSqlEditor ? (
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.create.sqlNext')}</p>
      ) : null}
      {error ? <DialogErrorText>{error}</DialogErrorText> : null}
    </CreateEditModalShell>
  );
};
