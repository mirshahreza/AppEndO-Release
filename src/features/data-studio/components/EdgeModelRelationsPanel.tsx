import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Network, Plus, TableProperties, Trash2, Waypoints } from 'lucide-react';
import type { EdgeModelAssociation } from '../../../shared/api/contracts/data-api';
import type {
  SchemaRelationEdge,
  SchemaRelationsSnapshot,
} from '../../../shared/api/contracts/data-sources/schemaRelations';
import {
  useEdgeModelQuery,
  useEdgeModelsQuery,
  usePatchEdgeModelMutation,
} from '../../../shared/api/queries/data-api';
import {
  useDataSourceObjectRelationsQuery,
  useDataSourcesQuery,
  useDropForeignKeyConstraintMutation,
} from '../../../shared/api/queries/data-sources';
import { isControlPlaneProtectedAssociationId } from '../../../shared/lib/controlPlaneEdgeModelGuards';
import type { LogicalRelationPeerTable } from '../../../shared/lib/buildEdgeSchemaFlowGraph';
import { canMutatePhysicalForeignKeys } from '../../../shared/lib/schemaObjectForeignKey';
import {
  AppButton,
  DestructiveConfirmBody,
  AppToast,
  ConfirmDialogShell,
  FloatingPanelShell,
  QueryErrorPanel,
} from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, BORDER_SUBTLE_CLASS, SURFACE_BG_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import {
  MODELER_FLOATING_PANEL_HEADER_CLASS,
  MODELER_FLOATING_PANEL_TITLE_CLASS,
  MODELER_PANEL_BORDER_RELATION_CLASS,
} from '../../../shared/data-studio/modelerChipStyles';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { cn } from '../../../lib/utils';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  resolveForeignKeyColumnOptions,
  suggestAssociationAlias,
  suggestForeignKeyColumn,
  type AssociationDraftInput,
} from '../lib/edgeModelAssociations';
import {
  toLogicalRelationGraphInputs,
  toLogicalRelationPeerTables,
} from '../lib/logicalRelationsForDiagram';
import { resolveEdgeModelImportType } from '../lib/explorerObjectKinds';
import { isControlPlaneSchemaObjectName } from '../lib/controlPlaneSchemaObjects';
import type { EdgeModelRelationsPanelEntry } from '../hooks/useEdgeModelRelationsManager';
import { useSchemaRelationsDiagramLayoutPersistence } from '../hooks/useSchemaRelationsDiagramLayoutPersistence';
import {
  EdgeSchemaRelationsDiagram,
  type RelationsConnectRequest,
  type RelationsEdgeClickPayload,
} from './EdgeSchemaRelationsDiagram';
import { EdgeModelAssociationDialog } from './EdgeModelAssociationDialog';
import { EdgeModelRelationsDatasheet } from './EdgeModelRelationsDatasheet';
import { RelationsAddTablePanel } from './RelationsAddTablePanel';
import {
  RelationsConvertNatureDialog,
  type RelationsConvertNatureRequest,
} from './RelationsConvertNatureDialog';
import { RelationsPhysicalRelationDialog } from './RelationsPhysicalRelationDialog';
import { RelationsPhysicalRulesDialog } from './RelationsPhysicalRulesDialog';
import { supportsPhysicalNatureConversion } from '../lib/edgeModelAssociations';
import {
  findPhysicalRelationForAssociation,
  physicalMatchesAssociation,
} from '../lib/relationNatureConversion';
import { formatActionError } from '../lib/dialogMessage';

const PANEL_BOUNDS = {
  minWidth: 560,
  maxWidth: 1100,
  minHeight: 360,
  maximizeInset: 16,
};

const RELATION_DELETE_TEXT = {
  logical: { title: 'confirmDelete.relation.logicalTitle', warning: 'confirmDelete.relation.logicalWarning' },
  physical: { title: 'confirmDelete.relation.physicalTitle', warning: 'confirmDelete.relation.physicalWarning' },
  both: { title: 'confirmDelete.relation.title', warning: 'confirmDelete.relation.bothWarning' },
} as const;

type RelationsViewMode = 'diagram' | 'datasheet';

type EdgeModelRelationsPanelProps = {
  panel: EdgeModelRelationsPanelEntry;
  onClose: () => void;
  onFocus: () => void;
};

type AssociationDialogState =
  | {
    mode: 'create';
    initialDraft: Partial<AssociationDraftInput> | null;
    /** When true, target came from a diagram connect — keep it fixed in the dialog. */
    lockTarget?: boolean;
    targetDisplayName?: string;
  }
  | { mode: 'edit'; association: EdgeModelAssociation };

const formatPeerModelLabel = (
  model: { objectName: string; labels?: { title?: string } },
  t: (key: string) => string,
): string => {
  const objectName = model.objectName.trim();
  const title = model.labels?.title?.trim() || '';
  if (title && title !== objectName) {
    return `${title} (${objectName})`;
  }
  return objectName || title || t('dataStudio.relation.unknownModel');
};

const resolveAssociationTargetDisplayName = (
  targetModelId: string,
  peers: ReadonlyArray<{ id: string; objectName: string; labels?: { title?: string } }>,
  t: (key: string) => string,
): string | null => {
  const target = peers.find((model) => model.id === targetModelId);
  return target ? formatPeerModelLabel(target, t) : null;
};

type PendingRelationDelete =
  | {
    kind: 'logical';
    association: EdgeModelAssociation;
    resolve?: (ok: boolean) => void;
  }
  | {
    kind: 'physical';
    relation: SchemaRelationEdge;
    resolve?: (ok: boolean) => void;
  }
  | {
    kind: 'both';
    association: EdgeModelAssociation;
    relation: SchemaRelationEdge;
    resolve?: (ok: boolean) => void;
  };

const findPhysicalRelation = (
  relations: ReadonlyArray<SchemaRelationEdge>,
  payload: RelationsEdgeClickPayload,
): SchemaRelationEdge | null => {
  const constraintName = payload.data.physicalConstraintName?.trim();
  if (constraintName) {
    const byName = relations.find((item) => item.constraintName === constraintName);
    if (byName) {
      return byName;
    }
  }
  const fromColumn = payload.data.fromColumn?.trim();
  const toColumn = payload.data.toColumn?.trim();
  if (!fromColumn) {
    return null;
  }
  return relations.find((item) => (
    item.fromTable === payload.sourceTable
    && item.toTable === payload.targetTable
    && item.fromColumn === fromColumn
    && (!toColumn || item.toColumn === toColumn)
  )) ?? null;
};

export const EdgeModelRelationsPanel: React.FC<EdgeModelRelationsPanelProps> = ({
  panel,
  onClose,
  onFocus,
}) => {
  const [viewMode, setViewMode] = useState<RelationsViewMode>('diagram');
  const [addTableOpen, setAddTableOpen] = useState(false);
  const [userAddedTables, setUserAddedTables] = useState<LogicalRelationPeerTable[]>([]);
  const [hiddenTableNames, setHiddenTableNames] = useState<Set<string>>(() => new Set());
  const [liveSnapshot, setLiveSnapshot] = useState<SchemaRelationsSnapshot | null>(null);
  const [associationDialog, setAssociationDialog] = useState<AssociationDialogState | null>(null);
  const [convertRequest, setConvertRequest] = useState<RelationsConvertNatureRequest | null>(null);
  const [physicalDialogRelation, setPhysicalDialogRelation] = useState<SchemaRelationEdge | null>(null);
  const [rulesDialogRelation, setRulesDialogRelation] = useState<SchemaRelationEdge | null>(null);
  const t = useOptionalCultureT();
  const [pendingDelete, setPendingDelete] = useState<PendingRelationDelete | null>(null);
  const [pendingDeleteError, setPendingDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const objectType = resolveEdgeModelImportType(panel.context.row.objectKind);
  const edgeModelId = panel.context.row.edgeModelId;
  const focusObjectName = panel.context.row.name;

  const dataSourcesQuery = useDataSourcesQuery();
  const modelsQuery = useEdgeModelsQuery();
  const edgeModelQuery = useEdgeModelQuery(edgeModelId);
  const patchModelMutation = usePatchEdgeModelMutation();
  const dropFkMutation = useDropForeignKeyConstraintMutation();

  const dataSourceType = useMemo(
    () => (dataSourcesQuery.data?.items ?? []).find((item) => item.id === panel.context.dataSourceId)?.type
      ?? null,
    [dataSourcesQuery.data?.items, panel.context.dataSourceId],
  );
  const relationsQuery = useDataSourceObjectRelationsQuery(
    panel.context.dataSourceId,
    objectType,
    focusObjectName,
    Boolean(objectType),
  );
  const layoutPersistence = useSchemaRelationsDiagramLayoutPersistence({
    dataSourceId: panel.context.dataSourceId,
    objectName: focusObjectName,
    edgeModelId,
  });

  const baseSnapshot = relationsQuery.data ?? null;

  useEffect(() => {
    setLiveSnapshot(baseSnapshot);
  }, [baseSnapshot]);

  useEffect(() => {
    setUserAddedTables([]);
    setHiddenTableNames(new Set());
  }, [panel.context.dataSourceId, focusObjectName]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const focusModel = edgeModelQuery.data ?? null;
  const protectedAssociationIdsRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!focusModel || !isControlPlaneSchemaObjectName(focusModel.objectName)) {
      protectedAssociationIdsRef.current = new Set();
      return;
    }
    if (protectedAssociationIdsRef.current.size === 0) {
      protectedAssociationIdsRef.current = new Set(
        focusModel.associations.map((association) => association.id),
      );
    }
  }, [focusModel]);

  const sameSourceModels = useMemo(
    () => (modelsQuery.data ?? []).filter(
      (model) => model.dataSourceId === panel.context.dataSourceId,
    ),
    [modelsQuery.data, panel.context.dataSourceId],
  );

  const associations = focusModel?.associations ?? [];
  const isAssociationLocked = useCallback((associationId: string) => (
    isControlPlaneProtectedAssociationId(
      focusObjectName,
      associationId,
      protectedAssociationIdsRef.current,
    )
  ), [focusObjectName]);

  const logicalRelations = useMemo(() => {
    if (!focusModel) {
      return [];
    }
    return toLogicalRelationGraphInputs(focusModel, sameSourceModels);
  }, [focusModel, sameSourceModels]);

  /** Only association targets missing from the physical snapshot — not every peer model. */
  const associationExtraTables = useMemo(() => {
    const existing = new Set((liveSnapshot ?? baseSnapshot)?.tables.map((table) => table.name) ?? []);
    if (!focusModel) {
      return [];
    }
    return toLogicalRelationPeerTables(associations, sameSourceModels, existing);
  }, [associations, baseSnapshot, focusModel, liveSnapshot, sameSourceModels]);

  const extraTables = useMemo(() => {
    const byName = new Map<string, LogicalRelationPeerTable>();
    for (const table of associationExtraTables) {
      byName.set(table.name, table);
    }
    for (const table of userAddedTables) {
      if (!byName.has(table.name)) {
        byName.set(table.name, table);
      }
    }
    return [...byName.values()];
  }, [associationExtraTables, userAddedTables]);

  const presentObjectNames = useMemo(() => {
    const names = new Set<string>([(liveSnapshot ?? baseSnapshot)?.focusObject ?? focusObjectName]);
    for (const table of (liveSnapshot ?? baseSnapshot)?.tables ?? []) {
      if (!hiddenTableNames.has(table.name)) {
        names.add(table.name);
      }
    }
    for (const table of extraTables) {
      if (!hiddenTableNames.has(table.name)) {
        names.add(table.name);
      }
    }
    return names;
  }, [baseSnapshot, extraTables, focusObjectName, hiddenTableNames, liveSnapshot]);

  const peerModelsForAdd = useMemo(
    () => sameSourceModels.filter((model) => model.objectName !== focusObjectName),
    [focusObjectName, sameSourceModels],
  );

  const relationsSnapshot = baseSnapshot;
  const relations = liveSnapshot?.relations ?? baseSnapshot?.relations ?? [];
  const allowLogicalEdit = Boolean(edgeModelId && focusModel);

  const modelByObjectName = useMemo(() => {
    const map = new Map<string, (typeof sameSourceModels)[number]>();
    for (const model of sameSourceModels) {
      const key = model.objectName.trim().toLowerCase();
      if (!key) {
        continue;
      }
      map.set(key, model);
    }
    return map;
  }, [sameSourceModels]);

  const persistAssociations = useCallback(async (
    next: EdgeModelAssociation[],
    successText: string | null = t('dataStudio.relation.notice.saved'),
  ) => {
    if (!edgeModelId) {
      throw new Error(t('dataStudio.relation.notice.openModelFirst'));
    }
    // A failure is shown by the dialog that asked for the change.
    await patchModelMutation.mutateAsync({
      modelId: edgeModelId,
      patch: { associations: next },
    });
    if (successText) {
      setNotice({ type: 'success', text: successText });
    }
  }, [edgeModelId, patchModelMutation, t]);

  const handleConnectTables = useCallback((request: RelationsConnectRequest) => {
    if (!focusModel) {
      setNotice({
        type: 'error',
        text: t('dataStudio.relation.notice.openModelFirst'),
      });
      return;
    }

    const focus = focusObjectName;
    const peerTable = request.sourceTable === focus
      ? request.targetTable
      : request.sourceTable;
    const peer = modelByObjectName.get(peerTable.trim().toLowerCase());
    if (!peer) {
      setNotice({
        type: 'error',
        text: interpolateOperationsTemplate(t('dataStudio.relation.error.noPeerModel'), { name: peerTable }),
      });
      return;
    }
    if (!peer.id?.trim()) {
      setNotice({
        type: 'error',
        text: interpolateOperationsTemplate(t('dataStudio.relation.error.noPeerModel'), { name: peerTable }),
      });
      return;
    }

    const kind = request.sourceTable === focus ? 'belongsTo' : 'hasMany';
    const usedAliases = new Set(associations.map((item) => item.as));
    const foreignKeyOptions = resolveForeignKeyColumnOptions({
      kind,
      sourceColumns: focusModel.columns,
      targetColumns: peer.columns,
    });
    const referencedName = kind === 'belongsTo' ? peer.objectName : focusModel.objectName;
    const foreignKey = suggestForeignKeyColumn(foreignKeyOptions, referencedName);
    setAssociationDialog({
      mode: 'create',
      lockTarget: true,
      targetDisplayName: formatPeerModelLabel(peer, t),
      initialDraft: {
        kind,
        targetModelId: peer.id,
        foreignKey,
        as: suggestAssociationAlias(kind, peer.objectName, usedAliases, foreignKey),
      },
    });
  }, [associations, focusModel, focusObjectName, modelByObjectName, t]);

  const handleEdgeSelect = useCallback((payload: RelationsEdgeClickPayload) => {
    if (payload.data.relationNature === 'physical') {
      const relation = findPhysicalRelation(relations, payload);
      if (relation) {
        setPhysicalDialogRelation(relation);
      }
      return;
    }
    const associationId = payload.data.associationId;
    if (!associationId || !focusModel) {
      return;
    }
    const association = associations.find((item) => item.id === associationId);
    if (!association) {
      return;
    }
    setAssociationDialog({ mode: 'edit', association });
  }, [associations, focusModel, relations]);

  const handleSaveAssociation = useCallback(async (association: EdgeModelAssociation) => {
    if (!focusModel) {
      return;
    }
    const exists = associations.some((item) => item.id === association.id);
    const next = exists
      ? associations.map((item) => (item.id === association.id ? association : item))
      : [...associations, association];
    await persistAssociations(next);
  }, [associations, focusModel, persistAssociations]);

  const canConvertAssociationToPhysical = useCallback((association: EdgeModelAssociation) => {
    if (!supportsPhysicalNatureConversion(association.kind)) {
      return false;
    }
    if (!canMutatePhysicalForeignKeys(dataSourceType, objectType ?? 'TABLE', focusObjectName)) {
      return false;
    }
    if (isAssociationLocked(association.id)) {
      return false;
    }
    const target = sameSourceModels.find((model) => model.id === association.targetModelId);
    if (!target) {
      return false;
    }
    return !relations.some((relation) => physicalMatchesAssociation({
      association,
      focusObjectName,
      targetObjectName: target.objectName,
      relation,
    }));
  }, [
    dataSourceType,
    focusObjectName,
    isAssociationLocked,
    objectType,
    relations,
    sameSourceModels,
  ]);

  const canDropPhysicalRelation = useCallback((relation: SchemaRelationEdge) => (
    Boolean(
      relation.constraintName?.trim()
      && canMutatePhysicalForeignKeys(dataSourceType, 'TABLE', relation.fromTable),
    )
  ), [dataSourceType]);

  const canConvertPhysicalToLogical = useCallback((relation: SchemaRelationEdge) => {
    if (!focusModel || !canDropPhysicalRelation(relation)) {
      return false;
    }
    const hasAssociation = associations.some((association) => {
      const target = sameSourceModels.find((model) => model.id === association.targetModelId);
      if (!target) {
        return false;
      }
      return physicalMatchesAssociation({
        association,
        focusObjectName,
        targetObjectName: target.objectName,
        relation,
      });
    });
    if (hasAssociation) {
      return true;
    }
    const peerTable = relation.fromTable === focusObjectName
      ? relation.toTable
      : relation.fromTable;
    return sameSourceModels.some((model) => model.objectName === peerTable);
  }, [
    associations,
    canDropPhysicalRelation,
    focusModel,
    focusObjectName,
    sameSourceModels,
  ]);

  const canConvertAssociationToLogical = useCallback((association: EdgeModelAssociation) => {
    if (!supportsPhysicalNatureConversion(association.kind)) {
      return false;
    }
    if (isAssociationLocked(association.id)) {
      return false;
    }
    const target = sameSourceModels.find((model) => model.id === association.targetModelId);
    if (!target) {
      return false;
    }
    const relation = findPhysicalRelationForAssociation({
      association,
      focusObjectName,
      targetObjectName: target.objectName,
      relations,
    });
    return Boolean(relation && canDropPhysicalRelation(relation));
  }, [
    canDropPhysicalRelation,
    focusObjectName,
    isAssociationLocked,
    relations,
    sameSourceModels,
  ]);

  const dismissPendingDelete = useCallback((ok: boolean) => {
    pendingDelete?.resolve?.(ok);
    setPendingDelete(null);
    setPendingDeleteError(null);
  }, [pendingDelete]);

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete || isDeleting) {
      return;
    }

    let logicalRemoved = false;
    setPendingDeleteError(null);
    setIsDeleting(true);
    try {
      if (pendingDelete.kind === 'logical' || pendingDelete.kind === 'both') {
        if (!focusModel) {
          dismissPendingDelete(false);
          return;
        }
        if (isAssociationLocked(pendingDelete.association.id)) {
          setNotice({ type: 'error', text: t('dataStudio.relation.locked') });
          dismissPendingDelete(false);
          return;
        }
        const next = associations.filter((item) => item.id !== pendingDelete.association.id);
        await persistAssociations(
          next,
          // With a foreign key still to drop, the one message comes after both steps.
          pendingDelete.kind === 'both' ? null : t('dataStudio.relation.notice.logicalDeleted'),
        );
        logicalRemoved = true;
      }

      if (pendingDelete.kind === 'physical' || pendingDelete.kind === 'both') {
        const constraintName = pendingDelete.relation.constraintName;
        if (!constraintName) {
          if (logicalRemoved) {
            setNotice({ type: 'error', text: t('dataStudio.relation.error.onlyLogicalDeleted') });
          }
          dismissPendingDelete(false);
          return;
        }
        await dropFkMutation.mutateAsync({
          dataSourceId: panel.context.dataSourceId,
          tableName: pendingDelete.relation.fromTable,
          constraintName,
        });
        setNotice({
          type: 'success',
          text: t(pendingDelete.kind === 'both'
            ? 'dataStudio.relation.notice.bothDeleted'
            : 'dataStudio.relation.notice.physicalDeleted'),
        });
        void relationsQuery.refetch();
      }

      pendingDelete.resolve?.(true);
      setPendingDelete(null);
      setAssociationDialog(null);
    } catch (error) {
      if (logicalRemoved && pendingDelete.kind === 'both') {
        // Only the foreign key is left: the dialog now asks about that part, and a retry drops only it.
        const partial = t('dataStudio.relation.error.foreignKeyKept');
        const reason = formatActionError(error, t, 'dataStudio.relation.error.foreignKeyKept');
        setPendingDelete({ kind: 'physical', relation: pendingDelete.relation, resolve: pendingDelete.resolve });
        setPendingDeleteError(reason === partial
          ? partial
          : interpolateOperationsTemplate(
            t('dataStudio.relation.error.foreignKeyKeptReason'),
            { reason: `\u2068${reason}\u2069` },
          ));
      } else {
        setPendingDeleteError(formatActionError(error, t));
      }
    } finally {
      setIsDeleting(false);
    }
  }, [
    associations,
    dismissPendingDelete,
    dropFkMutation,
    focusModel,
    isAssociationLocked,
    isDeleting,
    panel.context.dataSourceId,
    pendingDelete,
    persistAssociations,
    relationsQuery,
    t,
  ]);

  const handleAddTables = useCallback((objectNames: string[]) => {
    const snapshotTableNames = new Set(
      (liveSnapshot ?? baseSnapshot)?.tables.map((table) => table.name) ?? [],
    );
    setHiddenTableNames((current) => {
      if (current.size === 0) {
        return current;
      }
      const next = new Set(current);
      let changed = false;
      for (const objectName of objectNames) {
        if (next.delete(objectName)) {
          changed = true;
        }
      }
      return changed ? next : current;
    });
    setUserAddedTables((current) => {
      const byName = new Map(current.map((table) => [table.name, table] as const));
      for (const objectName of objectNames) {
        if (
          byName.has(objectName)
          || presentObjectNames.has(objectName)
          || snapshotTableNames.has(objectName)
        ) {
          continue;
        }
        const model = modelByObjectName.get(objectName.trim().toLowerCase());
        if (!model) {
          continue;
        }
        byName.set(objectName, {
          name: objectName,
          columns: model.columns.map((column) => ({
            name: column.name,
            dataType: column.dataType || 'unknown',
            isPrimaryKey: Boolean(column.isPrimaryKey),
          })),
        });
      }
      return [...byName.values()];
    });
  }, [baseSnapshot, liveSnapshot, modelByObjectName, presentObjectNames]);

  const handleRemoveTable = useCallback((tableName: string) => {
    if (!tableName || tableName === focusObjectName) {
      return;
    }
    setUserAddedTables((current) => current.filter((table) => table.name !== tableName));
    setHiddenTableNames((current) => {
      if (current.has(tableName)) {
        return current;
      }
      const next = new Set(current);
      next.add(tableName);
      return next;
    });
  }, [focusObjectName]);

  return (
    <>
      {notice ? (
        <AppToast type={notice.type} text={notice.text} className="!z-[240]" />
      ) : null}

      <FloatingPanelShell
        open
        onClose={onClose}
        onPointerDown={onFocus}
        title={`${t('dataStudio.relation.panel.title')} · \u2068${panel.context.dataSourceName}\u2069 / \u2068${focusObjectName}\u2069`}
        titleIcon={<Waypoints className="h-3.5 w-3.5 text-violet-600" />}
        bounds={PANEL_BOUNDS}
        defaultWidth={760}
        defaultHeight={520}
        initialPosition="bottom-right"
        initialOffset={{
          x: panel.cascadeIndex * 28,
          y: panel.cascadeIndex * 28,
        }}
        dragFromHeaderOnly
        enableDrag
        enableResize
        enableMaximize
        initialMaximized
        enterScale={false}
        zIndex={panel.zOrder}
        borderClassName={MODELER_PANEL_BORDER_RELATION_CLASS}
        headerClassName={MODELER_FLOATING_PANEL_HEADER_CLASS}
        titleClassName={MODELER_FLOATING_PANEL_TITLE_CLASS}
      >
        <div className={cn('flex h-full min-h-0 flex-col overflow-hidden', SURFACE_BG_CLASS)}>
          <div className={cn('flex shrink-0 flex-wrap items-center justify-between gap-2 border-b p-2', BORDER_SUBTLE_CLASS)}>
            <div
              className={cn(
                'inline-flex overflow-hidden rounded-md border',
                BORDER_DEFAULT_CLASS,
                SURFACE_BG_CLASS,
              )}
              role="group"
              aria-label={t('dataStudio.relation.panel.view')}
            >
              <AppButton
                type="button"
                size="sm"
                intent={viewMode === 'diagram' ? 'toggle-on' : 'toggle-off'}
                aria-pressed={viewMode === 'diagram'}
                className={cn(
                  'min-w-0 !rounded-none !border-y-0 !border-s-0 !border-e',
                )}
                onClick={() => setViewMode('diagram')}
              >
                <Network className="h-3.5 w-3.5" />
                {t('dataStudio.relation.panel.diagram')}
              </AppButton>
              <AppButton
                type="button"
                size="sm"
                intent={viewMode === 'datasheet' ? 'toggle-on' : 'toggle-off'}
                aria-pressed={viewMode === 'datasheet'}
                className={cn(
                  'min-w-0 !rounded-none !border-0',
                )}
                onClick={() => setViewMode('datasheet')}
              >
                <TableProperties className="h-3.5 w-3.5" />
                {t('dataStudio.relation.panel.list')}
              </AppButton>
            </div>

            <AppButton
              intent="secondary"
              size="sm"
              disabled={viewMode === 'datasheet' && !allowLogicalEdit}
              onClick={() => {
                if (viewMode === 'diagram') {
                  setAddTableOpen(true);
                  return;
                }
                if (!allowLogicalEdit) {
                  setNotice({
                    type: 'error',
                    text: t('dataStudio.relation.notice.openModelFirst'),
                  });
                  return;
                }
                setAssociationDialog({ mode: 'create', initialDraft: null, lockTarget: false });
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              {t(viewMode === 'diagram' ? 'dataStudio.relation.addTable' : 'dataStudio.relation.add')}
            </AppButton>
          </div>

          {!edgeModelId && viewMode === 'diagram' ? (
            <p className="shrink-0 border-b border-amber-200/80 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
              {t('dataStudio.relation.panel.physicalOnly')}
            </p>
          ) : null}

          <div className="relative min-h-0 flex-1">
            {relationsQuery.isLoading || layoutPersistence.isLayoutHydrating || (
              Boolean(edgeModelId) && edgeModelQuery.isLoading
            ) ? (
              <p role="status" className={cn('p-3 text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.relation.panel.loading')}</p>
            ) : relationsQuery.isError || (edgeModelQuery.isError && !focusModel) ? (
              <div className="h-full overflow-y-auto">
                <QueryErrorPanel
                  className="!h-auto min-h-[12rem]"
                  message={formatActionError(relationsQuery.error ?? edgeModelQuery.error, t, 'dataStudio.relation.panel.loadFailed')}
                  onRetry={() => {
                    if (relationsQuery.isError) void relationsQuery.refetch();
                    if (edgeModelQuery.isError) void edgeModelQuery.refetch();
                  }}
                  isRetrying={relationsQuery.isFetching || edgeModelQuery.isFetching}
                />
              </div>
            ) : (
              <>
                <div
                  className={cn(
                    'absolute inset-0 transition-[opacity,transform] duration-300 ease-out',
                    viewMode === 'diagram'
                      ? 'z-[1] translate-y-0 opacity-100'
                      : 'pointer-events-none z-0 translate-y-1.5 opacity-0',
                  )}
                  aria-hidden={viewMode !== 'diagram'}
                >
                  {!relationsSnapshot ? (
                    <p className={cn('p-3 text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.relation.panel.empty')}</p>
                  ) : (
                    <EdgeSchemaRelationsDiagram
                      key={`${panel.context.dataSourceId}:${relationsSnapshot.focusObject}`}
                      snapshot={relationsSnapshot}
                      dataSourceId={panel.context.dataSourceId}
                      savedLayout={layoutPersistence.savedLayout}
                      onLayoutCommit={layoutPersistence.persistLayout}
                      onSnapshotChange={setLiveSnapshot}
                      logicalRelations={logicalRelations}
                      extraTables={extraTables}
                      hiddenTableNames={hiddenTableNames}
                      allowLogicalEdit={allowLogicalEdit}
                      onConnectTables={handleConnectTables}
                      onEdgeSelect={handleEdgeSelect}
                      onRemoveTable={handleRemoveTable}
                      onLogicalEditBlocked={(reason) => setNotice({ type: 'error', text: reason })}
                    />
                  )}
                </div>

                <div
                  className={cn(
                    'absolute inset-0 transition-[opacity,transform] duration-300 ease-out',
                    viewMode === 'datasheet'
                      ? 'z-[1] translate-y-0 opacity-100'
                      : 'pointer-events-none z-0 -translate-y-1.5 opacity-0',
                  )}
                  aria-hidden={viewMode !== 'datasheet'}
                >
                  <EdgeModelRelationsDatasheet
                    dataSourceId={panel.context.dataSourceId}
                    dataSourceName={panel.context.dataSourceName}
                    dataSourceType={dataSourceType}
                    objectName={focusObjectName}
                    objectType={objectType ?? 'TABLE'}
                    physicalRelations={relations}
                    associations={associations}
                    peerModels={sameSourceModels}
                    isLoading={relationsQuery.isLoading}
                    canEditLogical={allowLogicalEdit}
                    isAssociationLocked={isAssociationLocked}
                    onEditLogical={(association) => setAssociationDialog({ mode: 'edit', association })}
                    onDeleteLogical={(association) => setPendingDelete({ kind: 'logical', association })}
                    onDeleteBoth={(association, relation) => setPendingDelete({
                      kind: 'both',
                      association,
                      relation,
                    })}
                    onEditPhysical={(relation) => setPhysicalDialogRelation(relation)}
                    onPhysicalChanged={() => { void relationsQuery.refetch(); }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </FloatingPanelShell>

      <RelationsAddTablePanel
        open={addTableOpen}
        onClose={() => setAddTableOpen(false)}
        peerModels={peerModelsForAdd}
        presentObjectNames={presentObjectNames}
        loadError={modelsQuery.isError && !modelsQuery.data
          ? formatActionError(modelsQuery.error, t, 'dataStudio.relation.addTable.loadFailed')
          : null}
        onRetry={() => { void modelsQuery.refetch(); }}
        isRetrying={modelsQuery.isFetching}
        isLoading={modelsQuery.isLoading}
        zIndex={panel.zOrder + 20}
        onAdd={handleAddTables}
      />

      {focusModel && convertRequest ? (
        <RelationsConvertNatureDialog
          open
          request={convertRequest}
          onClose={() => setConvertRequest(null)}
          dataSourceId={panel.context.dataSourceId}
          focusModel={focusModel}
          peerModels={sameSourceModels}
          associations={associations}
          elevated
          onLogicalAdded={async (association) => {
            await persistAssociations(
              [...associations, association],
              t('dataStudio.relation.notice.saved'),
            );
          }}
          onPhysicalChanged={() => {
            void relationsQuery.refetch();
            setNotice({
              type: 'success',
              text: convertRequest.direction === 'logical-to-physical'
                ? t('dataStudio.relation.notice.convertedToPhysical')
                : t('dataStudio.relation.notice.convertedToLogical'),
            });
          }}
        />
      ) : null}

      {focusModel && associationDialog ? (
        <EdgeModelAssociationDialog
          open
          onClose={() => setAssociationDialog(null)}
          mode={associationDialog.mode}
          dataSourceId={panel.context.dataSourceId}
          dataSourceType={dataSourceType}
          sourceModelId={focusModel.id}
          sourceObjectName={focusModel.objectName}
          sourcePrimaryKey={focusModel.primaryKey}
          sourceColumns={focusModel.columns}
          peerModels={sameSourceModels}
          existing={associations}
          initial={associationDialog.mode === 'edit' ? associationDialog.association : null}
          initialDraft={associationDialog.mode === 'create' ? associationDialog.initialDraft : null}
          lockTarget={associationDialog.mode === 'create' ? Boolean(associationDialog.lockTarget) : false}
          targetDisplayName={
            associationDialog.mode === 'create'
              ? (associationDialog.targetDisplayName ?? null)
              : resolveAssociationTargetDisplayName(
                associationDialog.association.targetModelId,
                sameSourceModels,
                t,
              )
          }
          locked={
            associationDialog.mode === 'edit'
            && isAssociationLocked(associationDialog.association.id)
          }
          elevated
          onSave={handleSaveAssociation}
          onDelete={
            associationDialog.mode === 'edit'
              ? () => {
                const target = sameSourceModels.find(
                  (model) => model.id === associationDialog.association.targetModelId,
                );
                const twin = target
                  ? findPhysicalRelationForAssociation({
                    association: associationDialog.association,
                    focusObjectName,
                    targetObjectName: target.objectName,
                    relations,
                  })
                  : null;
                if (twin) {
                  setPendingDelete({
                    kind: 'both',
                    association: associationDialog.association,
                    relation: twin,
                  });
                } else {
                  setPendingDelete({ kind: 'logical', association: associationDialog.association });
                }
                setAssociationDialog(null);
              }
              : undefined
          }
          onConvertToPhysical={
            associationDialog.mode === 'edit'
            && canConvertAssociationToPhysical(associationDialog.association)
              ? () => {
                setConvertRequest({
                  direction: 'logical-to-physical',
                  association: associationDialog.association,
                });
                setAssociationDialog(null);
              }
              : undefined
          }
          onConvertToLogical={
            associationDialog.mode === 'edit'
            && canConvertAssociationToLogical(associationDialog.association)
              ? () => {
                const target = sameSourceModels.find(
                  (model) => model.id === associationDialog.association.targetModelId,
                );
                if (!target) {
                  setNotice({ type: 'error', text: t('dataStudio.relation.error.targetNotFound') });
                  return;
                }
                const relation = findPhysicalRelationForAssociation({
                  association: associationDialog.association,
                  focusObjectName,
                  targetObjectName: target.objectName,
                  relations,
                });
                if (!relation) {
                  setNotice({ type: 'error', text: t('dataStudio.relation.error.noMatchingKey') });
                  return;
                }
                setConvertRequest({
                  direction: 'physical-to-logical',
                  relation,
                });
                setAssociationDialog(null);
              }
              : undefined
          }
          onThroughTableCreated={(result) => {
            void modelsQuery.refetch();
            void relationsQuery.refetch();
            setUserAddedTables((current) => {
              if (current.some((table) => table.name === result.throughObjectName)) {
                return current;
              }
              return [
                ...current,
                {
                  name: result.throughObjectName,
                  columns: [
                    { name: 'id', dataType: 'bigint', isPrimaryKey: true },
                    { name: result.foreignKey, dataType: 'bigint', isPrimaryKey: false },
                    { name: result.otherKey, dataType: 'bigint', isPrimaryKey: false },
                  ],
                },
              ];
            });
            setNotice({
              type: 'success',
              text: interpolateOperationsTemplate(
                t('dataStudio.relation.throughCreated'),
                { name: `\u2068${result.throughObjectName}\u2069` },
              ),
            });
          }}
        />
      ) : null}

      {physicalDialogRelation ? (
        <RelationsPhysicalRelationDialog
          open
          relation={physicalDialogRelation}
          onClose={() => setPhysicalDialogRelation(null)}
          elevated
          canDrop={canDropPhysicalRelation(physicalDialogRelation)
            && physicalDialogRelation.fromTable === focusObjectName}
          canEditRules={canDropPhysicalRelation(physicalDialogRelation)}
          canConvertToLogical={canConvertPhysicalToLogical(physicalDialogRelation)}
          onDrop={() => {
            setPendingDelete({ kind: 'physical', relation: physicalDialogRelation });
            setPhysicalDialogRelation(null);
          }}
          onEditRules={() => {
            setRulesDialogRelation(physicalDialogRelation);
          }}
          onConvertToLogical={() => {
            if (!focusModel) {
              setNotice({
                type: 'error',
                text: t('dataStudio.relation.notice.openModelFirst'),
              });
              return;
            }
            setConvertRequest({
              direction: 'physical-to-logical',
              relation: physicalDialogRelation,
            });
            setPhysicalDialogRelation(null);
          }}
        />
      ) : null}

      {rulesDialogRelation ? (
        <RelationsPhysicalRulesDialog
          open
          relation={rulesDialogRelation}
          dataSourceId={panel.context.dataSourceId}
          elevated
          onClose={() => setRulesDialogRelation(null)}
          onConstraintDropped={() => { void relationsQuery.refetch(); }}
          onSaved={(next) => {
            void relationsQuery.refetch();
            setNotice({ type: 'success', text: t('dataStudio.relation.notice.rulesUpdated') });
            setPhysicalDialogRelation((current) => (
              current
              && current.fromTable === rulesDialogRelation.fromTable
              && current.fromColumn === rulesDialogRelation.fromColumn
              && current.toTable === rulesDialogRelation.toTable
              && current.toColumn === rulesDialogRelation.toColumn
                ? {
                  ...current,
                  onDelete: next.onDelete,
                  onUpdate: next.onUpdate,
                }
                : current
            ));
          }}
        />
      ) : null}

      {pendingDelete ? (
        <ConfirmDialogShell
          size="sm"
          title={t(RELATION_DELETE_TEXT[pendingDelete.kind].title)}
          icon={<Trash2 className="h-4 w-4" />}
          backdropClassName="!z-[520]"
          onClose={() => dismissPendingDelete(false)}
          onConfirm={() => { void handleConfirmDelete(); }}
          confirmLabel={t(RELATION_DELETE_TEXT[pendingDelete.kind].title)}
          isConfirming={isDeleting}
          confirmingLabel={t('actions.deleting')}
          error={pendingDeleteError}
        >
          <DestructiveConfirmBody
            question={t('confirmDelete.relation.question')}
            warning={t(RELATION_DELETE_TEXT[pendingDelete.kind].warning)}
            entityName={pendingDelete.kind === 'physical'
              ? pendingDelete.relation.constraintName ?? pendingDelete.relation.fromTable
              : pendingDelete.association.as}
            entityDetail={pendingDelete.kind === 'logical'
              ? undefined
              : pendingDelete.kind === 'physical'
                ? pendingDelete.relation.fromTable
                : pendingDelete.relation.constraintName ?? undefined}
          />
        </ConfirmDialogShell>
      ) : null}
    </>
  );
};
