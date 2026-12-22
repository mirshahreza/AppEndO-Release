import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Table2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import { useImportEdgeModelMutation, usePatchEdgeModelMutation } from '../../../shared/api/queries/data-api';
import {
  useAddForeignKeyConstraintMutation,
  useCreateSchemaObjectMutation,
} from '../../../shared/api/queries/data-sources';
import { canMutatePhysicalForeignKeys, suggestForeignKeyConstraintName } from '../../../shared/lib/schemaObjectForeignKey';
import { sanitizeSchemaObjectNameInput, validateSchemaObjectName } from '../../../shared/lib/schemaObjectName';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiCheckbox,
  UiInput,
} from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { formatActionError, formatDialogMessage, type DialogMessage } from '../lib/dialogMessage';
import { createEdgeModelColumnFromNativeType } from '../lib/edgeModelColumnUtils';
import {
  preferredForeignKeyColumnName,
  resolveModelPrimaryKey,
  suggestThroughTableName,
} from '../lib/edgeModelAssociations';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';

export type CreatedThroughTableResult = {
  throughModelId: string;
  throughObjectName: string;
  foreignKey: string;
  otherKey: string;
};

type RelationsCreateThroughTableDialogProps = {
  open: boolean;
  onClose: () => void;
  dataSourceId: string;
  dataSourceType: string | null;
  sourceModel: Pick<EdgeModelDefinition, 'id' | 'objectName' | 'primaryKey' | 'columns'>;
  targetModel: Pick<EdgeModelDefinition, 'id' | 'objectName' | 'primaryKey' | 'columns'>;
  existingObjectNames: ReadonlySet<string>;
  elevated?: boolean;
  onCreated: (result: CreatedThroughTableResult) => void;
};

const nameIssue = (name: string): DialogMessage | null => {
  if (!validateSchemaObjectName(name)) {
    return null;
  }
  return {
    key: name.startsWith('base_') ? 'dataStudio.create.nameReserved' : 'dataStudio.create.nameRule',
  };
};

export const RelationsCreateThroughTableDialog: React.FC<RelationsCreateThroughTableDialogProps> = ({
  open,
  onClose,
  dataSourceId,
  dataSourceType,
  sourceModel,
  targetModel,
  existingObjectNames,
  elevated = false,
  onCreated,
}) => {
  const t = useOptionalCultureT();
  const createTableMutation = useCreateSchemaObjectMutation();
  const importModelMutation = useImportEdgeModelMutation();
  const patchModelMutation = usePatchEdgeModelMutation();
  const addFkMutation = useAddForeignKeyConstraintMutation();

  const sourcePk = useMemo(() => resolveModelPrimaryKey(sourceModel), [sourceModel]);
  const targetPk = useMemo(() => resolveModelPrimaryKey(targetModel), [targetModel]);
  const canCreatePhysicalFks = canMutatePhysicalForeignKeys(
    dataSourceType,
    'TABLE',
    'junction_table',
  );

  const [tableName, setTableName] = useState('');
  const [foreignKey, setForeignKey] = useState('');
  const [otherKey, setOtherKey] = useState('');
  const [createPhysicalFks, setCreatePhysicalFks] = useState(true);
  /** Name of the table that exists although a later step failed; creating it again would fail. */
  const [createdTable, setCreatedTable] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setTableName(suggestThroughTableName(
      sourceModel.objectName,
      targetModel.objectName,
      existingObjectNames,
    ));
    setForeignKey(preferredForeignKeyColumnName(sourceModel.objectName));
    setOtherKey(preferredForeignKeyColumnName(targetModel.objectName));
    setCreatePhysicalFks(canCreatePhysicalFks);
    setCreatedTable(null);
    setError(null);
  }, [
    canCreatePhysicalFks,
    existingObjectNames,
    open,
    sourceModel.objectName,
    targetModel.objectName,
  ]);

  if (!open) {
    return null;
  }

  const issueText = (issue: DialogMessage | null) => (issue ? formatDialogMessage(t, issue) : null);
  const tableNameError = issueText(
    existingObjectNames.has(tableName.trim())
      ? { key: 'dataStudio.relation.through.nameUsed', params: { name: tableName.trim() } }
      : nameIssue(tableName),
  );
  const foreignKeyError = issueText(nameIssue(foreignKey));
  const otherKeyError = issueText(
    foreignKey.trim() && foreignKey.trim() === otherKey.trim()
      ? { key: 'dataStudio.relation.error.sameKeys' }
      : nameIssue(otherKey),
  );
  const keylessModel = !sourcePk ? sourceModel : !targetPk ? targetModel : null;
  const canSubmit = !isSubmitting
    && !createdTable
    && !keylessModel
    && !tableNameError
    && !foreignKeyError
    && !otherKeyError;
  const fieldsDisabled = isSubmitting || Boolean(createdTable);
  const title = t('dataStudio.relation.through.title');
  const pointsAt = (
    objectName: string,
    key: { columnName: string; dataType: string } | null,
  ) => (key
    ? formatDialogMessage(t, {
      key: 'dataStudio.relation.through.pointsAt',
      params: { name: `${objectName}.${key.columnName}`, type: key.dataType },
    })
    : undefined);

  const handleConfirm = async () => {
    if (!canSubmit || !sourcePk || !targetPk) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    let tableExists = false;

    try {
      const objectName = tableName.trim();
      await createTableMutation.mutateAsync({
        dataSourceId,
        objectName,
        objectType: 'TABLE',
      });
      tableExists = true;

      const imported = await importModelMutation.mutateAsync({
        dataSourceId,
        objectName,
        objectType: 'TABLE',
      });

      const sourceFkColumn = createEdgeModelColumnFromNativeType(
        foreignKey.trim(),
        sourcePk.dataType,
        { nullable: false },
      );
      const targetFkColumn = createEdgeModelColumnFromNativeType(
        otherKey.trim(),
        targetPk.dataType,
        { nullable: false },
      );

      const patched = await patchModelMutation.mutateAsync({
        modelId: imported.id,
        patch: {
          columns: [...imported.columns, sourceFkColumn, targetFkColumn],
        },
      });

      if (createPhysicalFks && canCreatePhysicalFks) {
        await addFkMutation.mutateAsync({
          dataSourceId,
          tableName: objectName,
          columnName: foreignKey.trim(),
          referencedTable: sourceModel.objectName,
          referencedColumn: sourcePk.columnName,
          constraintName: suggestForeignKeyConstraintName(objectName, foreignKey.trim()),
        });
        await addFkMutation.mutateAsync({
          dataSourceId,
          tableName: objectName,
          columnName: otherKey.trim(),
          referencedTable: targetModel.objectName,
          referencedColumn: targetPk.columnName,
          constraintName: suggestForeignKeyConstraintName(objectName, otherKey.trim()),
        });
      }

      onCreated({
        throughModelId: patched.id,
        throughObjectName: patched.objectName,
        foreignKey: foreignKey.trim(),
        otherKey: otherKey.trim(),
      });
      onClose();
    } catch (createError) {
      const reason = formatActionError(createError, t, 'dataStudio.relation.through.failed');
      if (tableExists) {
        setCreatedTable(tableName.trim());
      }
      setError(tableExists
        ? formatDialogMessage(t, {
          key: 'dataStudio.relation.through.partial',
          params: { name: tableName.trim() },
        })
        : reason);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <CreateEditModalShell
      size="lg"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Table2} title={title} />}
      subtitle={<bdi dir="ltr" className="font-mono">{`${sourceModel.objectName} ↔ ${targetModel.objectName}`}</bdi>}
      subtitleTone="muted"
      onClose={isSubmitting ? ignoreClose : onClose}
      onBackdropClick={isSubmitting ? ignoreClose : onClose}
      closeOnEscape={!isSubmitting}
      showCloseButton={!isSubmitting}
      backdropClassName={elevated ? '!z-[540]' : undefined}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isSubmitting} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t(createdTable ? 'actions.close' : 'actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={!canSubmit} onClick={() => { void handleConfirm(); }}>
            {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {t(isSubmitting ? 'dataStudio.create.creating' : 'dataStudio.relation.through.submit')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.through.intro')}</p>

        <FormField
          label={t('dataStudio.relation.through.tableName')}
          required
          hint={t('dataStudio.relation.through.tableNameHint')}
          invalid={Boolean(tableNameError)}
          error={tableNameError}
        >
          <UiInput
            size="sm"
            autoDir={false}
            dir="ltr"
            value={tableName}
            disabled={fieldsDisabled}
            ariaLabel={t('dataStudio.relation.through.tableName')}
            className="w-full min-w-0 font-mono"
            onChange={(event) => setTableName(sanitizeSchemaObjectNameInput(event.target.value))}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            label={t('dataStudio.relation.foreignKeySource')}
            required
            hint={pointsAt(sourceModel.objectName, sourcePk)}
            invalid={Boolean(foreignKeyError)}
            error={foreignKeyError}
          >
            <UiInput
              size="sm"
              autoDir={false}
              dir="ltr"
              value={foreignKey}
              disabled={fieldsDisabled}
              ariaLabel={t('dataStudio.relation.foreignKeySource')}
              className="w-full min-w-0 font-mono"
              onChange={(event) => setForeignKey(sanitizeSchemaObjectNameInput(event.target.value))}
            />
          </FormField>
          <FormField
            label={t('dataStudio.relation.otherKey')}
            required
            hint={pointsAt(targetModel.objectName, targetPk)}
            invalid={Boolean(otherKeyError)}
            error={otherKeyError}
          >
            <UiInput
              size="sm"
              autoDir={false}
              dir="ltr"
              value={otherKey}
              disabled={fieldsDisabled}
              ariaLabel={t('dataStudio.relation.otherKey')}
              className="w-full min-w-0 font-mono"
              onChange={(event) => setOtherKey(sanitizeSchemaObjectNameInput(event.target.value))}
            />
          </FormField>
        </div>

        {canCreatePhysicalFks ? (
          <UiCheckbox
            size="sm"
            checked={createPhysicalFks}
            disabled={fieldsDisabled}
            onChange={(event) => setCreatePhysicalFks(event.target.checked)}
          >
            {t('dataStudio.relation.through.physical')}
          </UiCheckbox>
        ) : (
          <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.through.noPhysical')}</p>
        )}

        {keylessModel ? (
          <DialogErrorText>
            {formatDialogMessage(t, {
              key: 'dataStudio.relation.error.noPrimaryKey',
              params: { name: keylessModel.objectName },
            })}
          </DialogErrorText>
        ) : null}
        {error ? <DialogErrorText>{error}</DialogErrorText> : null}
      </div>
    </CreateEditModalShell>
  );
};
