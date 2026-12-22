import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Loader2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { EdgeModelAssociation, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import {
  useAddForeignKeyConstraintMutation,
  useDropForeignKeyConstraintMutation,
} from '../../../shared/api/queries/data-sources';
import {
  AppButton,
  CreateEditModalShell,
} from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { formatActionError, formatDialogMessage, type DialogMessage } from '../lib/dialogMessage';
import { associationKindLabelKey } from '../lib/edgeModelAssociations';
import {
  buildAddForeignKeyFromPlan,
  ensureUniqueAssociationAlias,
  findAssociationForPhysicalRelation,
  planLogicalToPhysical,
  planPhysicalToLogical,
} from '../lib/relationNatureConversion';
import {
  ColumnMappingText,
  DialogErrorText,
  DialogFactList,
  DialogHeaderTitle,
  ignoreClose,
} from './DialogParts';

export type RelationsConvertNatureRequest =
  | {
    direction: 'logical-to-physical';
    association: EdgeModelAssociation;
  }
  | {
    direction: 'physical-to-logical';
    relation: SchemaRelationEdge;
  };

type RelationsConvertNatureDialogProps = {
  open: boolean;
  request: RelationsConvertNatureRequest | null;
  onClose: () => void;
  dataSourceId: string;
  focusModel: EdgeModelDefinition;
  peerModels: ReadonlyArray<EdgeModelDefinition>;
  associations: ReadonlyArray<EdgeModelAssociation>;
  elevated?: boolean;
  onLogicalAdded: (association: EdgeModelAssociation) => Promise<void> | void;
  onPhysicalChanged: () => void;
};

export const RelationsConvertNatureDialog: React.FC<RelationsConvertNatureDialogProps> = ({
  open,
  request,
  onClose,
  dataSourceId,
  focusModel,
  peerModels,
  associations,
  elevated = false,
  onLogicalAdded,
  onPhysicalChanged,
}) => {
  const t = useOptionalCultureT();
  const addMutation = useAddForeignKeyConstraintMutation();
  const dropMutation = useDropForeignKeyConstraintMutation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modelById = useMemo(() => {
    const map = new Map<string, EdgeModelDefinition>();
    map.set(focusModel.id, focusModel);
    for (const model of peerModels) {
      map.set(model.id, model);
    }
    return map;
  }, [focusModel, peerModels]);

  const logicalPlan = useMemo(() => {
    if (!request || request.direction !== 'logical-to-physical') {
      return null;
    }
    const targetModel = modelById.get(request.association.targetModelId);
    if (!targetModel) {
      return { error: { key: 'dataStudio.relation.error.targetNotFound' } };
    }
    return planLogicalToPhysical({
      association: request.association,
      focusModel,
      targetModel,
    });
  }, [focusModel, modelById, request]);

  const existingLogical = useMemo(() => {
    if (!request || request.direction !== 'physical-to-logical') {
      return null;
    }
    return findAssociationForPhysicalRelation({
      relation: request.relation,
      focusObjectName: focusModel.objectName,
      associations,
      models: [focusModel, ...peerModels],
    });
  }, [associations, focusModel, peerModels, request]);

  const physicalPlan = useMemo(() => {
    if (!request || request.direction !== 'physical-to-logical') {
      return null;
    }
    if (existingLogical) {
      return { association: existingLogical, alreadyPresent: true as const };
    }
    return planPhysicalToLogical({
      focusObjectName: focusModel.objectName,
      relation: request.relation,
      models: [focusModel, ...peerModels],
      dataSourceId,
      existing: associations,
    });
  }, [associations, dataSourceId, existingLogical, focusModel, peerModels, request]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setError(null);
  }, [open, request]);

  if (!open || !request) {
    return null;
  }

  const toPhysical = request.direction === 'logical-to-physical';
  const title = t(toPhysical ? 'dataStudio.relation.convertToPhysical' : 'dataStudio.relation.convertToLogical');
  const constraintName = request.direction === 'physical-to-logical'
    ? request.relation.constraintName?.trim() ?? ''
    : '';
  const plan = toPhysical ? logicalPlan : physicalPlan;
  const planError = plan && 'error' in plan ? plan.error : null;
  const missingConstraint: DialogMessage | null = !toPhysical && !constraintName
    ? { key: 'dataStudio.relation.error.noConstraintName' }
    : null;
  const blocker = planError ?? missingConstraint;
  const canConfirm = Boolean(plan) && !blocker && !isSubmitting;

  const convertToPhysical = async () => {
    if (!logicalPlan || 'error' in logicalPlan) {
      return;
    }
    // Physical FK must stay reflected on the Edge model — keep the association.
    await addMutation.mutateAsync(buildAddForeignKeyFromPlan({ dataSourceId, plan: logicalPlan }));
  };

  const convertToLogical = async (relation: SchemaRelationEdge) => {
    if (!physicalPlan || 'error' in physicalPlan) {
      return;
    }
    if (!('alreadyPresent' in physicalPlan)) {
      const peerName = physicalPlan.kind === 'belongsTo'
        ? physicalPlan.toTable
        : physicalPlan.fromTable;
      await onLogicalAdded(ensureUniqueAssociationAlias(
        physicalPlan.association,
        associations,
        peerName,
      ));
    }
    await dropMutation.mutateAsync({
      dataSourceId,
      tableName: relation.fromTable,
      constraintName,
    });
  };

  const handleConfirm = async () => {
    if (!canConfirm) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      if (request.direction === 'logical-to-physical') {
        await convertToPhysical();
      } else {
        await convertToLogical(request.relation);
      }
      onPhysicalChanged();
      onClose();
    } catch (saveError) {
      setError(formatActionError(saveError, t, 'dataStudio.relation.convert.failed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const relationName = (association: EdgeModelAssociation) => (
    <>
      <bdi className="font-mono">{association.as}</bdi>
      {` · ${t(associationKindLabelKey(association.kind))}`}
    </>
  );
  const constraintLabel = (name: string) => (
    name
      ? <bdi dir="ltr" className="break-all font-mono">{name}</bdi>
      : t('dataStudio.relation.convert.unnamed')
  );

  const body = (() => {
    if (request.direction === 'logical-to-physical') {
      if (!logicalPlan || 'error' in logicalPlan) {
        return null;
      }
      return (
        <>
          <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.convert.toPhysicalIntro')}</p>
          <DialogFactList
            items={[
              { label: t('dataStudio.relation.convert.relation'), value: relationName(request.association) },
              {
                label: t('dataStudio.relation.convert.mapping'),
                value: (
                  <ColumnMappingText
                    fromTable={logicalPlan.tableName}
                    fromColumn={logicalPlan.columnName}
                    toTable={logicalPlan.referencedTable}
                    toColumn={logicalPlan.referencedColumn}
                  />
                ),
              },
              {
                label: t('dataStudio.relation.convert.constraint'),
                value: constraintLabel(logicalPlan.suggestedConstraintName),
              },
            ]}
          />
          {logicalPlan.altersPeerTable ? (
            <p className="text-xs text-amber-800">
              {formatDialogMessage(t, {
                key: 'dataStudio.relation.convert.altersPeer',
                params: { name: logicalPlan.tableName },
              })}
            </p>
          ) : null}
        </>
      );
    }

    if (!physicalPlan || 'error' in physicalPlan) {
      return null;
    }
    const { fromTable, fromColumn, toTable, toColumn } = request.relation;
    return (
      <>
        <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.convert.toLogicalIntro')}</p>
        <DialogFactList
          items={[
            { label: t('dataStudio.relation.convert.relation'), value: relationName(physicalPlan.association) },
            {
              label: t('dataStudio.relation.convert.mapping'),
              value: (
                <ColumnMappingText
                  fromTable={fromTable}
                  fromColumn={fromColumn}
                  toTable={toTable}
                  toColumn={toColumn}
                />
              ),
            },
            { label: t('dataStudio.relation.convert.constraint'), value: constraintLabel(constraintName) },
          ]}
        />
      </>
    );
  })();

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={ArrowLeftRight} title={title} name={focusModel.objectName} />}
      onClose={isSubmitting ? ignoreClose : onClose}
      onBackdropClick={isSubmitting ? ignoreClose : onClose}
      closeOnEscape={!isSubmitting}
      showCloseButton={!isSubmitting}
      backdropClassName={elevated ? '!z-[520]' : undefined}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isSubmitting} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={!canConfirm} onClick={() => { void handleConfirm(); }}>
            {isSubmitting
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <ArrowLeftRight className="h-3.5 w-3.5" />}
            {t(isSubmitting ? 'dataStudio.relation.convert.submitting' : 'dataStudio.relation.convert.submit')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        {body}
        {blocker ? <DialogErrorText>{formatDialogMessage(t, blocker)}</DialogErrorText> : null}
        {error ? <DialogErrorText>{error}</DialogErrorText> : null}
      </div>
    </CreateEditModalShell>
  );
};
