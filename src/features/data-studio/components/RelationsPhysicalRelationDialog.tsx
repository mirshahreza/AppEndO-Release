import React from 'react';
import { Link2, Settings2, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { formatReferentialActionLabel } from '../lib/relationNatureConversion';
import { DialogFactList, DialogHeaderTitle } from './DialogParts';
import { RelationsConvertHeaderAction } from './RelationsConvertHeaderAction';

type RelationsPhysicalRelationDialogProps = {
  open: boolean;
  relation: SchemaRelationEdge | null;
  onClose: () => void;
  canDrop?: boolean;
  canEditRules?: boolean;
  canConvertToLogical?: boolean;
  elevated?: boolean;
  onDrop?: () => void;
  onEditRules?: () => void;
  onConvertToLogical?: () => void;
};

export const RelationsPhysicalRelationDialog: React.FC<RelationsPhysicalRelationDialogProps> = ({
  open,
  relation,
  onClose,
  canDrop = false,
  canEditRules = false,
  canConvertToLogical = false,
  elevated = false,
  onDrop,
  onEditRules,
  onConvertToLogical,
}) => {
  const t = useOptionalCultureT();

  if (!open || !relation) {
    return null;
  }

  const name = relation.constraintName?.trim()
    || `${relation.fromColumn} → ${relation.toColumn}`;
  const rulesLabel = formatReferentialActionLabel(relation.onDelete, relation.onUpdate);
  const title = t('dataStudio.relation.physical.title');

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Link2} iconClassName="text-violet-600" title={title} />}
      subtitle={(
        <div className="flex w-full min-w-0 items-center justify-between gap-2">
          <bdi dir="ltr" className={cn('min-w-0 truncate font-mono text-xs font-semibold', TEXT_DEFAULT_CLASS)}>
            {name}
          </bdi>
          {canConvertToLogical && onConvertToLogical ? (
            <RelationsConvertHeaderAction
              label={t('dataStudio.relation.convertToLogical')}
              onClick={onConvertToLogical}
            />
          ) : null}
        </div>
      )}
      subtitleTone="muted"
      subtitleClassName="!py-1"
      onClose={onClose}
      onBackdropClick={onClose}
      closeOnEscape
      showCloseButton
      backdropClassName={elevated ? '!z-[500]' : undefined}
      footer={(
        <>
          {canDrop && onDrop ? (
            <AppButton intent="destructive-soft" size="sm" className="me-auto" onClick={onDrop}>
              <Trash2 className="h-3.5 w-3.5" />
              {t('actions.delete')}
            </AppButton>
          ) : null}
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.close')}
          </AppButton>
          {canEditRules && onEditRules ? (
            <AppButton intent="primary" size="sm" onClick={onEditRules}>
              <Settings2 className="h-3.5 w-3.5" />
              {t('dataStudio.relation.physical.editRules')}
            </AppButton>
          ) : null}
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.physical.intro')}</p>
        <DialogFactList
          items={[
            {
              label: t('dataStudio.relation.physical.from'),
              value: <bdi dir="ltr" className="break-all font-mono">{`${relation.fromTable}.${relation.fromColumn}`}</bdi>,
            },
            {
              label: t('dataStudio.relation.physical.to'),
              value: <bdi dir="ltr" className="break-all font-mono">{`${relation.toTable}.${relation.toColumn}`}</bdi>,
            },
            {
              label: t('dataStudio.relation.physical.rules'),
              value: rulesLabel
                ? <bdi dir="ltr" className="font-mono">{rulesLabel}</bdi>
                : t('dataStudio.relation.physical.defaultRule'),
            },
          ]}
        />
      </div>
    </CreateEditModalShell>
  );
};
