import React from 'react';
import { Fingerprint, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import { TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import type { EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import { DialogHeaderTitle } from './DialogParts';

const MetaField: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className={cn('text-xs', TEXT_MUTED_CLASS)}>{label}</dt>
    <dd className={cn('break-words font-mono text-sm font-semibold', TEXT_STRONG_CLASS)}>
      <bdi>{value}</bdi>
    </dd>
  </div>
);

type EdgeModelModelerIdentityDialogProps = {
  open: boolean;
  onClose: () => void;
  model: EdgeModelDefinition;
};

export const EdgeModelModelerIdentityDialog: React.FC<EdgeModelModelerIdentityDialogProps> = ({
  open,
  onClose,
  model,
}) => {
  const t = useOptionalCultureT();

  if (!open) {
    return null;
  }

  const primaryKeyLabel = Array.isArray(model.primaryKey)
    ? model.primaryKey.join(', ')
    : model.primaryKey;
  const schemaLabel = model.sequelize.schema ?? model.schema;
  const title = t('dataStudio.identity.title');

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Fingerprint} title={title} name={model.objectName} />}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <dl className="flex flex-col gap-3">
        <MetaField label={t('dataStudio.identity.model')} value={model.sequelize.modelName} />
        <MetaField label={t('dataStudio.identity.table')} value={model.sequelize.tableName} />
        {schemaLabel ? (
          <MetaField label={t('dataStudio.identity.schema')} value={schemaLabel} />
        ) : null}
        <MetaField label={t('dataStudio.identity.primaryKey')} value={primaryKeyLabel} />
        <MetaField label={t('dataStudio.identity.fingerprint')} value={model.schemaFingerprint} />
      </dl>
    </CreateEditModalShell>
  );
};
