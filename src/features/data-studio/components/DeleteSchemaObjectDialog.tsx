import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, Trash2, Waypoints } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { SchemaObjectDeletePreview } from '../../../shared/api/contracts/data-sources/deleteSchemaObjectPreview';
import {
  ConfirmDialogShell,
  DestructiveConfirmBody,
  UiInput,
} from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { useSchemaObjectDeletePreviewQuery } from '../../../shared/api/queries/data-sources';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS,
  resolveExplorerSchemaQuery,
} from '../lib/explorerObjectKinds';
import type { DataStudioExplorerObjectRow } from '../types';

type DeleteSchemaObjectDialogProps = {
  target: DataStudioExplorerObjectRow | null;
  dataSourceId: string | null;
  isSubmitting: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

const INBOUND_PREVIEW_LIMIT = 6;

const useCountText = () => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  return (key: string, count: number) => interpolateOperationsTemplate(
    t(`confirmDelete.schemaObject.${key}`),
    { count: count.toLocaleString(locale) },
  );
};

const DeleteRelationImpactDetails: React.FC<{
  impact: NonNullable<SchemaObjectDeletePreview['relationImpact']>;
}> = ({ impact }) => {
  const t = useOptionalCultureT();
  const countText = useCountText();
  const inboundCount = impact.inboundRefs.length;
  if (!impact.edgeModelId && impact.outboundLogicalCount === 0 && inboundCount === 0) {
    return null;
  }

  const inboundPreview = impact.inboundRefs.slice(0, INBOUND_PREVIEW_LIMIT);
  const remainingInbound = inboundCount - inboundPreview.length;
  const remainingOutbound = Math.max(0, impact.outboundLogicalCount - impact.outboundAliases.length);

  return (
    <div className={cn('flex flex-col gap-1.5 text-xs', TEXT_DEFAULT_CLASS)}>
      <p className={cn('flex items-center gap-1.5 text-start font-semibold', TEXT_STRONG_CLASS)}>
        <Waypoints className="h-3.5 w-3.5 shrink-0 text-teal-600" aria-hidden="true" />
        {t('confirmDelete.schemaObject.relationsTitle')}
      </p>
      <ul className="flex list-disc flex-col gap-1 ps-5 text-start">
        {impact.edgeModelId ? (
          <li>
            {t(impact.willParkStudioMeta
              ? 'confirmDelete.schemaObject.edgeModelParked'
              : 'confirmDelete.schemaObject.edgeModel')}
          </li>
        ) : null}
        {impact.outboundLogicalCount > 0 ? (
          <li>
            {countText('outbound', impact.outboundLogicalCount)}
            {impact.outboundAliases.length > 0 ? (
              <span className={cn('mt-0.5 block font-mono break-words', TEXT_SECONDARY_CLASS)}>
                <bdi>{impact.outboundAliases.join(', ')}</bdi>
                {remainingOutbound > 0 ? <span className="font-sans"> {countText('more', remainingOutbound)}</span> : null}
              </span>
            ) : null}
          </li>
        ) : null}
        {inboundCount > 0 ? (
          <li>
            {countText('inbound', inboundCount)}
            <ul className={cn('mt-0.5 flex flex-col gap-0.5 font-mono', TEXT_SECONDARY_CLASS)}>
              {inboundPreview.map((ref) => (
                <li key={`${ref.peerObjectName}:${ref.as}:${ref.role}`} className="break-words">
                  <bdi>{`${ref.peerObjectName}.${ref.as}`}</bdi>
                </li>
              ))}
              {remainingInbound > 0 ? (
                <li className="font-sans">{countText('more', remainingInbound)}</li>
              ) : null}
            </ul>
          </li>
        ) : null}
      </ul>
    </div>
  );
};

const DeletePreviewDetails: React.FC<{
  target: DataStudioExplorerObjectRow;
  preview: SchemaObjectDeletePreview;
}> = ({ target, preview }) => {
  const t = useOptionalCultureT();
  const countText = useCountText();
  const hasColumns = target.objectKind === 'TABLE' || target.objectKind === 'VIEW';
  const remainingFieldCount = Math.max(0, preview.totalFieldCount - preview.fields.length);

  return (
    <div className={cn('flex flex-col gap-3 text-xs', TEXT_SECONDARY_CLASS)}>
      {target.objectKind === 'TABLE' && preview.rowCount !== null ? (
        <p className="text-start font-semibold text-rose-700">{countText('tableRows', preview.rowCount)}</p>
      ) : null}
      {target.objectKind === 'VIEW' && preview.rowCount !== null ? (
        <p className="text-start">{countText('viewRows', preview.rowCount)}</p>
      ) : null}

      {preview.relationImpact ? <DeleteRelationImpactDetails impact={preview.relationImpact} /> : null}

      {preview.totalFieldCount > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className={cn('text-start font-semibold', TEXT_STRONG_CLASS)}>
            {countText(hasColumns ? 'columns' : 'parameters', preview.totalFieldCount)}
          </p>
          <ul className="flex flex-col gap-1">
            {preview.fields.map((field) => (
              <li key={field.name} className={cn('flex min-w-0 items-center gap-2 font-mono', TEXT_DEFAULT_CLASS)}>
                <bdi className="min-w-0 truncate font-semibold">{field.name}</bdi>
                <bdi className={cn('min-w-0 truncate', TEXT_MUTED_CLASS)}>{field.dataType}</bdi>
                {field.isPrimaryKey ? (
                  <span className="inline-flex shrink-0 items-center gap-1 font-sans font-semibold text-amber-700">
                    <KeyRound className="h-3 w-3" aria-hidden />
                    {t('confirmDelete.schemaObject.primaryKey')}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {remainingFieldCount > 0 ? (
            <p className={cn('text-start', TEXT_MUTED_CLASS)}>{countText('more', remainingFieldCount)}</p>
          ) : null}
        </div>
      ) : (
        <p className={cn('text-start', TEXT_MUTED_CLASS)}>{t('confirmDelete.schemaObject.noFields')}</p>
      )}
    </div>
  );
};

export const DeleteSchemaObjectDialog: React.FC<DeleteSchemaObjectDialogProps> = ({
  target,
  dataSourceId,
  isSubmitting,
  error = null,
  onCancel,
  onConfirm,
}) => {
  const t = useOptionalCultureT();
  const [confirmName, setConfirmName] = useState('');

  const schemaQuery = useMemo(
    () => (target ? resolveExplorerSchemaQuery(target.objectKind) : null),
    [target],
  );

  const previewQuery = useSchemaObjectDeletePreviewQuery(
    dataSourceId,
    schemaQuery?.objectType ?? null,
    target?.name ?? null,
    schemaQuery?.functionKind,
    Boolean(target),
  );

  useEffect(() => {
    setConfirmName('');
  }, [target?.id]);

  if (!target) {
    return null;
  }

  const kind = t(DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS[target.objectKind]).toLowerCase();
  const kindText = (key: string) => interpolateOperationsTemplate(t(key), { kind });
  const title = kindText('confirmDelete.schemaObject.title');
  const typeNameLabel = kindText('confirmDelete.typeObjectName');
  const preview = previewQuery.data?.preview ?? null;
  const isLoadingPreview = previewQuery.isLoading && !previewQuery.data;
  const previewFailed = Boolean(previewQuery.data?.error ?? previewQuery.error);

  return (
    <ConfirmDialogShell
      size="lg"
      title={title}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={title}
      confirmDisabled={confirmName.trim() !== target.name}
      isConfirming={isSubmitting}
      confirmingLabel={t('actions.deleting')}
      error={error}
      auxiliaryFooter={(
        <div className="flex w-full min-w-0 flex-col gap-[2px]">
          <label className={cn('block ps-[4px] text-xs font-semibold', TEXT_SECONDARY_CLASS)}>{typeNameLabel}</label>
          <UiInput
            size="sm"
            aiAssist={false}
            autoDir={false}
            value={confirmName}
            onChange={(event) => setConfirmName(event.target.value)}
            placeholder={target.name}
            ariaLabel={typeNameLabel}
            className="font-mono"
            disabled={isSubmitting}
          />
          <p className={cn('ps-[4px] text-xs', TEXT_SECONDARY_CLASS)}>{t('confirmDelete.nameMustMatch')}</p>
        </div>
      )}
    >
      <DestructiveConfirmBody
        question={kindText('confirmDelete.schemaObject.question')}
        warning={t('confirmDelete.schemaObject.warning')}
        entityName={target.name}
        extra={(
          <div className={cn('mt-1 flex flex-col gap-3', isLoadingPreview && 'min-h-32')}>
            {isLoadingPreview ? (
              <p className={cn('text-start text-xs', TEXT_MUTED_CLASS)}>{t('confirmDelete.schemaObject.loading')}</p>
            ) : null}
            {!isLoadingPreview && previewFailed ? (
              <p className="text-start text-xs font-semibold text-amber-800">
                {t('confirmDelete.schemaObject.previewFailed')}
              </p>
            ) : null}
            {!isLoadingPreview && !previewFailed && preview ? (
              <DeletePreviewDetails target={target} preview={preview} />
            ) : null}
          </div>
        )}
      />
    </ConfirmDialogShell>
  );
};
