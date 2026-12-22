import React, { useEffect, useState } from 'react';
import { Loader2, Save, Settings2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import {
  FK_REFERENTIAL_ACTIONS,
  type FkReferentialAction,
} from '../../../shared/api/contracts/data-sources/foreignKeyConstraint';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import {
  useAddForeignKeyConstraintMutation,
  useDropForeignKeyConstraintMutation,
} from '../../../shared/api/queries/data-sources';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiSelect,
} from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import {
  ColumnMappingText,
  DialogErrorText,
  DialogFactList,
  DialogHeaderTitle,
  ignoreClose,
} from './DialogParts';
import { formatActionError } from '../lib/dialogMessage';

type RelationsPhysicalRulesDialogProps = {
  open: boolean;
  relation: SchemaRelationEdge | null;
  dataSourceId: string;
  elevated?: boolean;
  onClose: () => void;
  /** The old constraint is gone but the new one was not created: reload the relations. */
  onConstraintDropped?: () => void;
  onSaved: (next: {
    onDelete?: FkReferentialAction;
    onUpdate?: FkReferentialAction;
  }) => void;
};

const toAction = (value: string | null | undefined): '' | FkReferentialAction => {
  const trimmed = value?.trim().toUpperCase().replace(/_/g, ' ') ?? '';
  if ((FK_REFERENTIAL_ACTIONS as readonly string[]).includes(trimmed)) {
    return trimmed as FkReferentialAction;
  }
  return '';
};

export const RelationsPhysicalRulesDialog: React.FC<RelationsPhysicalRulesDialogProps> = ({
  open,
  relation,
  dataSourceId,
  elevated = false,
  onClose,
  onConstraintDropped,
  onSaved,
}) => {
  const t = useOptionalCultureT();
  const dropMutation = useDropForeignKeyConstraintMutation();
  const addMutation = useAddForeignKeyConstraintMutation();
  const [onDelete, setOnDelete] = useState<'' | FkReferentialAction>('');
  const [onUpdate, setOnUpdate] = useState<'' | FkReferentialAction>('');
  /** Set between the two steps, so a second save only creates the constraint again. */
  const [constraintDropped, setConstraintDropped] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !relation) {
      return;
    }
    setOnDelete(toAction(relation.onDelete));
    setOnUpdate(toAction(relation.onUpdate));
    setConstraintDropped(false);
    setError(null);
  }, [open, relation]);

  if (!open || !relation) {
    return null;
  }

  const constraintName = relation.constraintName?.trim() || '';
  const title = t('dataStudio.relation.rules.title');

  const handleSave = async () => {
    if (isSubmitting || !constraintName) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    let dropped = constraintDropped;
    try {
      if (!dropped) {
        await dropMutation.mutateAsync({
          dataSourceId,
          tableName: relation.fromTable,
          constraintName,
        });
        dropped = true;
        setConstraintDropped(true);
      }
      await addMutation.mutateAsync({
        dataSourceId,
        tableName: relation.fromTable,
        columnName: relation.fromColumn,
        referencedTable: relation.toTable,
        referencedColumn: relation.toColumn,
        constraintName,
        ...(onDelete ? { onDelete } : {}),
        ...(onUpdate ? { onUpdate } : {}),
      });
      onSaved({
        ...(onDelete ? { onDelete } : {}),
        ...(onUpdate ? { onUpdate } : {}),
      });
      onClose();
    } catch (saveError) {
      setError(formatActionError(saveError, t, 'dataStudio.relation.rules.failed'));
      if (dropped) {
        onConstraintDropped?.();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderRuleField = (
    labelKey: string,
    hintKey: string,
    value: '' | FkReferentialAction,
    onChange: (next: '' | FkReferentialAction) => void,
  ) => (
    <FormField label={t(labelKey)} hint={t(hintKey)}>
      <UiSelect
        size="sm"
        value={value}
        ariaLabel={t(labelKey)}
        placeholder={t('dataStudio.relation.physical.defaultRule')}
        disabled={isSubmitting}
        className="w-full min-w-0"
        onChange={(event) => onChange(event.target.value as '' | FkReferentialAction)}
      >
        {FK_REFERENTIAL_ACTIONS.map((action) => (
          <option key={action} value={action}>{action}</option>
        ))}
      </UiSelect>
    </FormField>
  );

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Settings2} title={title} />}
      onClose={isSubmitting ? ignoreClose : onClose}
      onBackdropClick={isSubmitting ? ignoreClose : onClose}
      closeOnEscape={!isSubmitting}
      showCloseButton={!isSubmitting}
      backdropClassName={elevated ? '!z-[540]' : undefined}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isSubmitting} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={isSubmitting || !constraintName}
            onClick={() => { void handleSave(); }}
          >
            {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {t(isSubmitting ? 'actions.saving' : 'dataStudio.relation.rules.save')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.rules.intro')}</p>
        <DialogFactList
          items={[
            {
              label: t('dataStudio.relation.convert.mapping'),
              value: (
                <ColumnMappingText
                  fromTable={relation.fromTable}
                  fromColumn={relation.fromColumn}
                  toTable={relation.toTable}
                  toColumn={relation.toColumn}
                />
              ),
            },
            {
              label: t('dataStudio.relation.convert.constraint'),
              value: constraintName
                ? <bdi dir="ltr" className="break-all font-mono">{constraintName}</bdi>
                : t('dataStudio.relation.convert.unnamed'),
            },
          ]}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {renderRuleField(
            'dataStudio.relation.rules.onDelete',
            'dataStudio.relation.rules.onDeleteHint',
            onDelete,
            setOnDelete,
          )}
          {renderRuleField(
            'dataStudio.relation.rules.onUpdate',
            'dataStudio.relation.rules.onUpdateHint',
            onUpdate,
            setOnUpdate,
          )}
        </div>
        {!constraintName ? (
          <DialogErrorText>{t('dataStudio.relation.error.noConstraintName')}</DialogErrorText>
        ) : null}
        {error ? (
          <DialogErrorText>
            {constraintDropped ? `${t('dataStudio.relation.rules.dropped')} ` : ''}
            {error}
          </DialogErrorText>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
