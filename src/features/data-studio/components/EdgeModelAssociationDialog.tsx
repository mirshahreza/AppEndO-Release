import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleDot,
  Layers,
  Link2,
  Loader2,
  Lock,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type {
  EdgeModelAssociation,
  EdgeModelColumn,
  EdgeModelDefinition,
} from '../../../shared/api/contracts/data-api';
import { cn } from '../../../lib/utils';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiCombobox,
  UiInput,
  UiOptionCardGroup,
  UiSelect,
} from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { formatActionError, formatDialogMessage } from '../lib/dialogMessage';
import {
  ASSOCIATION_KIND_OPTIONS,
  buildManualAssociation,
  foreignKeyOwnerForKind,
  isBelongsToManyAssociation,
  resolveForeignKeyColumnOptions,
  resolveAssociationTargetModelId,
  suggestAssociationAlias,
  suggestForeignKeyColumn,
  supportsPhysicalNatureConversion,
  validateAssociationDraft,
  type AssociationDraftIssue,
  type AssociationDraftInput,
  type AssociationKind,
} from '../lib/edgeModelAssociations';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';
import { RelationsConvertHeaderAction } from './RelationsConvertHeaderAction';
import {
  RelationsCreateThroughTableDialog,
  type CreatedThroughTableResult,
} from './RelationsCreateThroughTableDialog';

const KIND_ICONS: Record<AssociationKind, React.ComponentType<{ className?: string }>> = {
  belongsTo: Link2,
  hasOne: CircleDot,
  hasMany: Layers,
  belongsToMany: Share2,
};

const READ_ONLY_CLASS = 'w-full min-w-0';

const formatPeerModelLabel = (
  model: Pick<EdgeModelDefinition, 'objectName' | 'labels'>,
): string => {
  const objectName = model.objectName.trim();
  const title = model.labels?.title?.trim() || '';
  if (title && title !== objectName) {
    return `${title} (${objectName})`;
  }
  return objectName || title || model.objectName;
};

type EdgeModelAssociationDialogProps = {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  dataSourceId: string;
  dataSourceType: string | null;
  sourceModelId: string;
  sourceObjectName: string;
  sourcePrimaryKey: EdgeModelDefinition['primaryKey'];
  sourceColumns: ReadonlyArray<Pick<EdgeModelColumn, 'name' | 'dataType' | 'isPrimaryKey'>>;
  peerModels: ReadonlyArray<Pick<EdgeModelDefinition, 'id' | 'objectName' | 'labels' | 'columns' | 'primaryKey'>>;
  existing: ReadonlyArray<EdgeModelAssociation>;
  initial?: EdgeModelAssociation | null;
  /** Prefill for create mode (e.g. from diagram connect). */
  initialDraft?: Partial<AssociationDraftInput> | null;
  /** Create from diagram connect — target model is fixed. */
  lockTarget?: boolean;
  /** Explicit label for a locked target (preferred over resolving by id). */
  targetDisplayName?: string | null;
  /** Platform-protected association — no delete/convert. */
  locked?: boolean;
  /** Raise above floating Relations panels. */
  elevated?: boolean;
  /** A rejection keeps the dialog open and shows the reason. */
  onSave: (association: EdgeModelAssociation) => Promise<void>;
  onDelete?: () => void;
  /** Edit mode: offer conversion to a database foreign-key constraint. */
  onConvertToPhysical?: () => void;
  /** Edit mode: drop matching physical FK and keep this association. */
  onConvertToLogical?: () => void;
  /** After a through table is created (invalidate/refetch peers in parent). */
  onThroughTableCreated?: (result: CreatedThroughTableResult) => void;
};

const emptyDraft = (): AssociationDraftInput => ({
  kind: 'belongsTo',
  targetModelId: '',
  foreignKey: '',
  as: '',
  throughModelId: '',
  otherKey: '',
});

const draftFromAssociation = (association: EdgeModelAssociation): AssociationDraftInput => ({
  kind: association.kind,
  targetModelId: association.targetModelId,
  foreignKey: association.foreignKey,
  as: association.as,
  throughModelId: isBelongsToManyAssociation(association) ? association.throughModelId : '',
  otherKey: isBelongsToManyAssociation(association) ? association.otherKey : '',
});

export const EdgeModelAssociationDialog: React.FC<EdgeModelAssociationDialogProps> = ({
  open,
  onClose,
  mode,
  dataSourceId,
  dataSourceType,
  sourceModelId,
  sourceObjectName,
  sourcePrimaryKey,
  sourceColumns,
  peerModels,
  existing,
  initial = null,
  initialDraft = null,
  lockTarget = false,
  targetDisplayName = null,
  locked = false,
  elevated = false,
  onSave,
  onDelete,
  onConvertToPhysical,
  onConvertToLogical,
  onThroughTableCreated,
}) => {
  const t = useOptionalCultureT();
  const [draft, setDraft] = useState<AssociationDraftInput>(() => emptyDraft());
  const [issue, setIssue] = useState<AssociationDraftIssue | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [createdThroughLabel, setCreatedThroughLabel] = useState<string | null>(null);
  const [createThroughOpen, setCreateThroughOpen] = useState(false);
  const wasOpenRef = useRef(false);
  /** Once the user edits Include alias, stop auto-refilling from FK/target. */
  const aliasManuallyEditedRef = useRef(false);

  const clearErrors = () => {
    setIssue(null);
    setSaveError(null);
  };

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setCreateThroughOpen(false);
      return;
    }

    // Initialize only when the dialog opens — not when peerModels refresh after creating a through table.
    if (wasOpenRef.current) {
      return;
    }
    wasOpenRef.current = true;
    // Edit mode keeps the saved alias; create mode may auto-suggest until the user types.
    aliasManuallyEditedRef.current = Boolean(initial);

    if (initial) {
      setDraft(draftFromAssociation(initial));
    } else {
      const rawTargetId = initialDraft?.targetModelId ?? '';
      const resolvedId = resolveAssociationTargetModelId({
        targetModelId: rawTargetId,
        targetObjectName: targetDisplayName,
        peers: peerModels,
        sourceModelId,
      }) ?? rawTargetId;
      const kind = initialDraft?.kind ?? 'belongsTo';
      const foreignKey = initialDraft?.foreignKey ?? '';
      const peer = peerModels.find((model) => model.id === resolvedId) ?? null;
      const existingAliases = new Set(existing.map((item) => item.as));
      const suggestedAs = peer
        ? suggestAssociationAlias(kind, peer.objectName, existingAliases, foreignKey)
        : '';
      setDraft({
        ...emptyDraft(),
        ...initialDraft,
        kind,
        targetModelId: resolvedId,
        foreignKey,
        as: initialDraft?.as?.trim() ? initialDraft.as : suggestedAs,
        throughModelId: initialDraft?.throughModelId ?? '',
        otherKey: initialDraft?.otherKey ?? '',
      });
    }
    clearErrors();
    setNotice(null);
    setCreatedThroughLabel(null);
  }, [existing, initial, initialDraft, open, peerModels, sourceModelId, targetDisplayName]);

  const selectablePeers = useMemo(() => {
    const byObjectName = new Map<string, (typeof peerModels)[number]>();
    for (const model of peerModels) {
      if (model.id === sourceModelId) {
        continue;
      }
      const key = model.objectName.trim().toLowerCase();
      if (!key || byObjectName.has(key)) {
        continue;
      }
      byObjectName.set(key, model);
    }
    return [...byObjectName.values()].sort((left, right) => (
      formatPeerModelLabel(left).localeCompare(formatPeerModelLabel(right))
    ));
  }, [peerModels, sourceModelId]);

  const targetModelItems = useMemo(
    () => selectablePeers.map((model) => ({
      id: model.id,
      textValue: formatPeerModelLabel(model),
    })),
    [selectablePeers],
  );

  const resolvedTargetModelId = useMemo(
    () => resolveAssociationTargetModelId({
      targetModelId: draft.targetModelId,
      targetObjectName: targetDisplayName,
      peers: peerModels,
      sourceModelId,
    }),
    [draft.targetModelId, peerModels, sourceModelId, targetDisplayName],
  );

  const targetModel = useMemo(
    () => (
      peerModels.find((model) => model.id === resolvedTargetModelId)
      ?? peerModels.find((model) => model.id === draft.targetModelId)
      ?? null
    ),
    [draft.targetModelId, peerModels, resolvedTargetModelId],
  );

  const throughModel = useMemo(
    () => peerModels.find((model) => model.id === draft.throughModelId) ?? null,
    [draft.throughModelId, peerModels],
  );

  const throughModelItems = useMemo(() => {
    const exclude = new Set([sourceModelId, resolvedTargetModelId ?? '', draft.targetModelId]);
    const items = selectablePeers
      .filter((model) => !exclude.has(model.id))
      .map((model) => ({
        id: model.id,
        textValue: formatPeerModelLabel(model),
      }));
    if (
      draft.throughModelId
      && createdThroughLabel
      && !items.some((item) => item.id === draft.throughModelId)
    ) {
      items.unshift({
        id: draft.throughModelId,
        textValue: createdThroughLabel,
      });
    }
    return items;
  }, [
    createdThroughLabel,
    draft.targetModelId,
    draft.throughModelId,
    resolvedTargetModelId,
    selectablePeers,
    sourceModelId,
  ]);

  const existingObjectNames = useMemo(() => {
    const names = new Set<string>([sourceObjectName]);
    for (const model of peerModels) {
      names.add(model.objectName);
    }
    return names;
  }, [peerModels, sourceObjectName]);

  const resolvedTargetLabel = useMemo(() => {
    if (targetModel) {
      return formatPeerModelLabel(targetModel);
    }
    const explicit = targetDisplayName?.trim();
    if (explicit) {
      return explicit;
    }
    return '';
  }, [targetDisplayName, targetModel]);

  const resolvedThroughLabel = useMemo(() => (
    throughModel ? formatPeerModelLabel(throughModel) : ''
  ), [throughModel]);

  const isManyToMany = draft.kind === 'belongsToMany';

  const foreignKeyOptions = useMemo(() => {
    const options = resolveForeignKeyColumnOptions({
      kind: draft.kind,
      sourceColumns,
      targetColumns: targetModel?.columns ?? [],
      throughColumns: throughModel?.columns ?? [],
    });
    // Keep freshly created through-key values selectable before peerModels refetch lands.
    if (draft.foreignKey.trim() && !options.includes(draft.foreignKey.trim())) {
      return [draft.foreignKey.trim(), ...options];
    }
    return options;
  }, [draft.foreignKey, draft.kind, sourceColumns, targetModel?.columns, throughModel?.columns]);

  const otherKeyOptions = useMemo(() => {
    const options = (throughModel?.columns ?? []).map((column) => column.name);
    const otherKey = draft.otherKey?.trim() ?? '';
    if (otherKey && !options.includes(otherKey)) {
      return [otherKey, ...options];
    }
    return options;
  }, [draft.otherKey, throughModel?.columns]);

  const targetModelIds = useMemo(() => {
    const ids = new Set(
      peerModels
        .filter((model) => model.id !== sourceModelId)
        .map((model) => model.id),
    );
    if (resolvedTargetModelId) {
      ids.add(resolvedTargetModelId);
    }
    return ids;
  }, [peerModels, resolvedTargetModelId, sourceModelId]);

  const throughModelIds = useMemo(() => {
    const ids = new Set(
      peerModels
        .filter((model) => model.id !== sourceModelId)
        .map((model) => model.id),
    );
    if (draft.throughModelId) {
      ids.add(draft.throughModelId);
    }
    return ids;
  }, [draft.throughModelId, peerModels, sourceModelId]);

  const selectedKindOption = ASSOCIATION_KIND_OPTIONS.find((option) => option.value === draft.kind)
    ?? ASSOCIATION_KIND_OPTIONS[0]!;

  const fkOwner = foreignKeyOwnerForKind(draft.kind);
  const targetName = targetModel?.objectName ?? t('dataStudio.relation.targetModel');
  const keyHint = (key: string, name: string) => formatDialogMessage(t, { key, params: { name } });
  const fkOwnerLabel = fkOwner === 'through'
    ? keyHint('dataStudio.relation.throughColumnTo', sourceObjectName)
    : keyHint('dataStudio.relation.columnOn', fkOwner === 'source' ? sourceObjectName : targetName);

  // Edit opens as a read-only summary — only convert / delete (or platform lock).
  const fieldsReadOnly = mode === 'edit' || locked;
  const showFixedTarget = lockTarget || mode === 'edit';
  const canConvertNature = supportsPhysicalNatureConversion(draft.kind);
  const showConvertToPhysical = mode === 'edit'
    && canConvertNature
    && Boolean(onConvertToPhysical)
    && !locked;
  const showConvertToLogical = mode === 'edit'
    && canConvertNature
    && Boolean(onConvertToLogical)
    && !locked;
  const showCreateThroughAction = mode === 'create' && !fieldsReadOnly && isManyToMany;

  const handleOpenCreateThrough = () => {
    if (!targetModel) {
      setIssue({ key: 'dataStudio.relation.error.selectTarget' });
      return;
    }
    clearErrors();
    setCreateThroughOpen(true);
  };

  const handleThroughTableCreated = (result: CreatedThroughTableResult) => {
    setDraft((current) => ({
      ...current,
      kind: 'belongsToMany',
      throughModelId: result.throughModelId,
      foreignKey: result.foreignKey,
      otherKey: result.otherKey,
    }));
    setCreatedThroughLabel(result.throughObjectName);
    setNotice(formatDialogMessage(t, {
      key: 'dataStudio.relation.throughCreated',
      params: { name: result.throughObjectName },
    }));
    clearErrors();
    onThroughTableCreated?.(result);
  };

  const usedAliasesExcludingCurrent = (): Set<string> => (
    new Set(existing.filter((item) => item.id !== initial?.id).map((item) => item.as))
  );

  const handleKindChange = (kind: AssociationKind) => {
    if (fieldsReadOnly) {
      return;
    }
    setDraft((current) => {
      const nextTarget = peerModels.find((model) => model.id === current.targetModelId) ?? null;
      const nextThrough = peerModels.find((model) => model.id === current.throughModelId) ?? null;
      const existingAliases = usedAliasesExcludingCurrent();
      const nextFkOptions = resolveForeignKeyColumnOptions({
        kind,
        sourceColumns,
        targetColumns: nextTarget?.columns ?? [],
        throughColumns: nextThrough?.columns ?? [],
      });
      const referencedName = kind === 'belongsTo'
        ? (nextTarget?.objectName ?? '')
        : sourceObjectName;
      const nextForeignKey = kind === 'belongsToMany'
        ? suggestForeignKeyColumn(nextFkOptions, sourceObjectName)
        : lockTarget
          ? suggestForeignKeyColumn(nextFkOptions, referencedName)
          : '';
      return {
        ...current,
        kind,
        foreignKey: nextForeignKey,
        throughModelId: kind === 'belongsToMany' ? current.throughModelId : '',
        otherKey: kind === 'belongsToMany'
          ? suggestForeignKeyColumn(
            (nextThrough?.columns ?? []).map((column) => column.name),
            nextTarget?.objectName ?? '',
          )
          : '',
        as: aliasManuallyEditedRef.current && current.as.trim()
          ? current.as
          : (nextTarget
            ? suggestAssociationAlias(kind, nextTarget.objectName, existingAliases, nextForeignKey)
            : ''),
      };
    });
    clearErrors();
  };

  const handleTargetChange = (targetModelId: string) => {
    if (fieldsReadOnly || lockTarget) {
      return;
    }
    const nextTarget = peerModels.find((model) => model.id === targetModelId) ?? null;
    // Target change is a reshape — allow FK-driven alias suggestions again in create mode.
    if (!initial) {
      aliasManuallyEditedRef.current = false;
    }
    setDraft((current) => {
      const existingAliases = usedAliasesExcludingCurrent();
      const throughStillValid = current.throughModelId
        && current.throughModelId !== sourceModelId
        && current.throughModelId !== targetModelId;
      const nextThrough = throughStillValid
        ? peerModels.find((model) => model.id === current.throughModelId) ?? null
        : null;
      const nextForeignKey = current.kind === 'belongsToMany'
        ? suggestForeignKeyColumn(
          (nextThrough?.columns ?? []).map((column) => column.name),
          sourceObjectName,
        )
        : '';
      return {
        ...current,
        targetModelId,
        throughModelId: throughStillValid ? current.throughModelId : '',
        foreignKey: nextForeignKey,
        otherKey: current.kind === 'belongsToMany'
          ? suggestForeignKeyColumn(
            (nextThrough?.columns ?? []).map((column) => column.name),
            nextTarget?.objectName ?? '',
          )
          : '',
        as: aliasManuallyEditedRef.current && current.as.trim()
          ? current.as
          : (nextTarget
            ? suggestAssociationAlias(
              current.kind,
              nextTarget.objectName,
              existingAliases,
              nextForeignKey,
            )
            : current.as),
      };
    });
    clearErrors();
  };

  const handleForeignKeyChange = (foreignKey: string) => {
    if (fieldsReadOnly) {
      return;
    }
    setDraft((current) => {
      const nextTarget = peerModels.find((model) => model.id === current.targetModelId) ?? null;
      const existingAliases = usedAliasesExcludingCurrent();
      return {
        ...current,
        foreignKey,
        as: aliasManuallyEditedRef.current && current.as.trim()
          ? current.as
          : (nextTarget
            ? suggestAssociationAlias(
              current.kind,
              nextTarget.objectName,
              existingAliases,
              foreignKey,
            )
            : current.as),
      };
    });
    clearErrors();
  };

  const handleThroughChange = (throughModelId: string) => {
    if (fieldsReadOnly) {
      return;
    }
    const nextThrough = peerModels.find((model) => model.id === throughModelId) ?? null;
    const throughColumns = (nextThrough?.columns ?? []).map((column) => column.name);
    setDraft((current) => ({
      ...current,
      throughModelId,
      foreignKey: suggestForeignKeyColumn(throughColumns, sourceObjectName),
      otherKey: suggestForeignKeyColumn(throughColumns, targetModel?.objectName ?? ''),
    }));
    clearErrors();
  };

  const handleSave = async () => {
    if (fieldsReadOnly || isSaving) {
      return;
    }

    const targetModelId = resolvedTargetModelId || draft.targetModelId.trim();
    if (!targetModelId) {
      setIssue({ key: 'dataStudio.relation.error.selectTarget' });
      return;
    }

    const normalizedDraft: AssociationDraftInput = {
      ...draft,
      targetModelId,
      throughModelId: draft.kind === 'belongsToMany' ? draft.throughModelId : undefined,
      otherKey: draft.kind === 'belongsToMany' ? draft.otherKey : undefined,
    };

    const draftIssue = validateAssociationDraft(normalizedDraft, {
      sourceModelId,
      existing,
      editingId: initial?.id,
      foreignKeyOptions,
      otherKeyOptions,
      targetModelIds,
      throughModelIds,
    });
    if (draftIssue) {
      setIssue(draftIssue);
      return;
    }

    clearErrors();
    setIsSaving(true);
    try {
      await onSave(buildManualAssociation(normalizedDraft, initial?.id));
      onClose();
    } catch (error) {
      setSaveError(formatActionError(error, t, 'dataStudio.relation.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  if (!open) {
    return null;
  }

  const title = t(mode === 'edit' ? 'dataStudio.relation.titleEdit' : 'dataStudio.relation.titleCreate');
  const introKey = mode === 'create'
    ? 'dataStudio.relation.introCreate'
    : (isManyToMany ? 'dataStudio.relation.introEditMany' : 'dataStudio.relation.introEdit');
  const columnPlaceholder = (hasColumns: boolean) => {
    if (hasColumns) {
      return t('dataStudio.relation.selectColumn');
    }
    if (isManyToMany ? throughModel : targetModel) {
      return t('dataStudio.relation.noColumns');
    }
    return t(isManyToMany ? 'dataStudio.relation.selectThroughFirst' : 'dataStudio.relation.selectTargetFirst');
  };
  const renderReadOnlyValue = (value: string, ariaLabel: string, isCode = false) => (
    <UiInput
      size="sm"
      dir={isCode ? 'ltr' : undefined}
      readOnly
      value={value}
      ariaLabel={ariaLabel}
      className={READ_ONLY_CLASS}
    />
  );
  const foreignKeyLabel = t(isManyToMany ? 'dataStudio.relation.foreignKeySource' : 'dataStudio.relation.foreignKey');
  const closeDialog = isSaving ? ignoreClose : onClose;

  return (
    <>
      <CreateEditModalShell
        size="3xl"
        ariaLabel={title}
        title={<DialogHeaderTitle icon={Share2} iconClassName="text-teal-600" title={title} />}
        subtitle={(
          <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
            <bdi className={cn('min-w-0 truncate font-mono text-xs font-semibold', TEXT_DEFAULT_CLASS)}>
              {sourceObjectName}
            </bdi>
            {showConvertToLogical && onConvertToLogical ? (
              <RelationsConvertHeaderAction
                label={t('dataStudio.relation.convertToLogical')}
                onClick={onConvertToLogical}
              />
            ) : null}
            {showConvertToPhysical && onConvertToPhysical ? (
              <RelationsConvertHeaderAction
                label={t('dataStudio.relation.convertToPhysical')}
                onClick={onConvertToPhysical}
              />
            ) : null}
          </div>
        )}
        subtitleTone="muted"
        subtitleClassName="!py-1"
        onClose={closeDialog}
        onBackdropClick={closeDialog}
        closeOnEscape={!isSaving && !createThroughOpen}
        showCloseButton={!isSaving}
        backdropClassName={elevated ? '!z-[500]' : undefined}
        footer={(
          <>
            {mode === 'edit' && onDelete && !locked ? (
              <AppButton intent="destructive-soft" size="sm" className="me-auto" onClick={onDelete}>
                <Trash2 className="h-3.5 w-3.5" />
                {t('actions.delete')}
              </AppButton>
            ) : null}
            <AppButton intent="cancel" size="sm" disabled={isSaving} onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t(mode === 'create' ? 'actions.cancel' : 'actions.close')}
            </AppButton>
            {mode === 'create' ? (
              <AppButton intent="primary" size="sm" disabled={isSaving} onClick={() => { void handleSave(); }}>
                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                {t(isSaving ? 'actions.saving' : 'dataStudio.relation.add')}
              </AppButton>
            ) : null}
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t(introKey)}</p>

          {notice ? <p role="status" className="text-xs text-emerald-700">{notice}</p> : null}

          <div className="flex flex-col gap-1">
            {fieldsReadOnly ? (
              <FormField label={t('dataStudio.relation.kindLabel')}>
                {renderReadOnlyValue(t(selectedKindOption.labelKey), t('dataStudio.relation.kindLabel'))}
              </FormField>
            ) : (
              <UiOptionCardGroup
                label={t('dataStudio.relation.kindLabel')}
                ariaLabel={t('dataStudio.relation.kindLabel')}
                density="compact"
                columns={4}
                value={draft.kind}
                disabled={isSaving}
                options={ASSOCIATION_KIND_OPTIONS.map((option) => ({
                  value: option.value,
                  title: t(option.labelKey),
                  icon: KIND_ICONS[option.value],
                }))}
                onChange={(kind) => handleKindChange(kind as AssociationKind)}
              />
            )}
            <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(selectedKindOption.hintKey)}</p>
          </div>

          <FormField
            label={t('dataStudio.relation.targetModel')}
            hint={showFixedTarget
              ? (lockTarget ? t('dataStudio.relation.targetLockedHint') : undefined)
              : t('dataStudio.relation.targetHint')}
          >
            {showFixedTarget || fieldsReadOnly ? (
              renderReadOnlyValue(
                resolvedTargetLabel || t('dataStudio.relation.unknownModel'),
                t('dataStudio.relation.targetModel'),
              )
            ) : selectablePeers.length === 0 ? (
              <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.targetEmpty')}</p>
            ) : (
              <UiCombobox
                size="sm"
                value={draft.targetModelId}
                items={targetModelItems}
                ariaLabel={t('dataStudio.relation.targetModel')}
                placeholder={t('dataStudio.relation.targetPlaceholder')}
                menuTrigger="focus"
                className="w-full min-w-0"
                onChange={(event) => handleTargetChange(event.target.value)}
              />
            )}
          </FormField>

          {isManyToMany ? (
            <FormField label={t('dataStudio.relation.throughModel')} hint={t('dataStudio.relation.throughHint')}>
              <div className="flex flex-col gap-2">
                {fieldsReadOnly ? (
                  renderReadOnlyValue(
                    resolvedThroughLabel || draft.throughModelId || t('dataStudio.relation.unknownModel'),
                    t('dataStudio.relation.throughModel'),
                  )
                ) : (
                  <>
                    {throughModelItems.length > 0 ? (
                      <UiCombobox
                        size="sm"
                        value={draft.throughModelId ?? ''}
                        items={throughModelItems}
                        ariaLabel={t('dataStudio.relation.throughModel')}
                        placeholder={t('dataStudio.relation.targetPlaceholder')}
                        menuTrigger="focus"
                        className="w-full min-w-0"
                        onChange={(event) => handleThroughChange(event.target.value)}
                      />
                    ) : (
                      <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.relation.throughEmpty')}</p>
                    )}
                    {showCreateThroughAction ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <AppButton
                          type="button"
                          intent="secondary"
                          size="sm"
                          disabled={!targetModel || isSaving}
                          onClick={handleOpenCreateThrough}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {t('dataStudio.relation.createThrough')}
                        </AppButton>
                        {!targetModel ? (
                          <span className={cn('text-xs', TEXT_MUTED_CLASS)}>
                            {t('dataStudio.relation.throughNeedsTarget')}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </FormField>
          ) : null}

          <FormField label={foreignKeyLabel} hint={fkOwnerLabel}>
            {fieldsReadOnly ? renderReadOnlyValue(draft.foreignKey, foreignKeyLabel, true) : (
              <UiSelect
                size="sm"
                value={draft.foreignKey}
                disabled={foreignKeyOptions.length === 0 || isSaving}
                ariaLabel={foreignKeyLabel}
                placeholder={columnPlaceholder(foreignKeyOptions.length > 0)}
                className="w-full min-w-0"
                onChange={(event) => handleForeignKeyChange(event.target.value)}
              >
                {foreignKeyOptions.map((columnName) => (
                  <option key={columnName} value={columnName}>{columnName}</option>
                ))}
              </UiSelect>
            )}
          </FormField>

          {isManyToMany ? (
            <FormField
              label={t('dataStudio.relation.otherKey')}
              hint={keyHint('dataStudio.relation.throughColumnTo', targetName)}
            >
              {fieldsReadOnly ? renderReadOnlyValue(draft.otherKey ?? '', t('dataStudio.relation.otherKey'), true) : (
                <UiSelect
                  size="sm"
                  value={draft.otherKey ?? ''}
                  disabled={otherKeyOptions.length === 0 || isSaving}
                  ariaLabel={t('dataStudio.relation.otherKey')}
                  placeholder={columnPlaceholder(otherKeyOptions.length > 0)}
                  className="w-full min-w-0"
                  onChange={(event) => {
                    setDraft((current) => ({ ...current, otherKey: event.target.value }));
                    clearErrors();
                  }}
                >
                  {otherKeyOptions.map((columnName) => (
                    <option key={columnName} value={columnName}>{columnName}</option>
                  ))}
                </UiSelect>
              )}
            </FormField>
          ) : null}

          <FormField
            label={t('dataStudio.relation.alias')}
            hint={t('dataStudio.relation.aliasHint')}
            invalid={issue?.field === 'alias'}
            error={issue?.field === 'alias' ? formatDialogMessage(t, issue) : undefined}
          >
            {fieldsReadOnly ? renderReadOnlyValue(draft.as, t('dataStudio.relation.alias'), true) : (
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                value={draft.as}
                // On the input only: on FormField it would show the same message a second time.
                feedbackPlacement="below"
                disabled={isSaving}
                ariaLabel={t('dataStudio.relation.alias')}
                className="w-full min-w-0 font-mono"
                onChange={(event) => {
                  aliasManuallyEditedRef.current = true;
                  setDraft((current) => ({ ...current, as: event.target.value }));
                  clearErrors();
                }}
              />
            )}
          </FormField>

          {issue && issue.field !== 'alias' ? (
            <DialogErrorText>{formatDialogMessage(t, issue)}</DialogErrorText>
          ) : null}
          {saveError ? <DialogErrorText>{saveError}</DialogErrorText> : null}

          {locked ? (
            <p className="inline-flex items-center gap-1.5 text-xs text-amber-700">
              <Lock className="h-3.5 w-3.5" aria-hidden />
              {t('dataStudio.relation.locked')}
            </p>
          ) : null}
        </div>
      </CreateEditModalShell>

    {showCreateThroughAction && targetModel ? (
      <RelationsCreateThroughTableDialog
        open={createThroughOpen}
        onClose={() => setCreateThroughOpen(false)}
        dataSourceId={dataSourceId}
        dataSourceType={dataSourceType}
        sourceModel={{
          id: sourceModelId,
          objectName: sourceObjectName,
          primaryKey: sourcePrimaryKey,
          columns: sourceColumns as EdgeModelDefinition['columns'],
        }}
        targetModel={targetModel}
        existingObjectNames={existingObjectNames}
        elevated={elevated}
        onCreated={handleThroughTableCreated}
      />
    ) : null}
    </>
  );
};
