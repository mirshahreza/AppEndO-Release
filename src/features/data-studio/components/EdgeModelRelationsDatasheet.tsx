import React, { useMemo } from 'react';
import { Eye, Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { EdgeModelAssociation, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import { tierUsesCardLayout } from '../../../shared/lib/appTableGridPresentation';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  AppGridRowActions,
  AppTableGrid,
  type AppTableGridColumnDef,
  type GridRowActionItem,
} from '../../../shared/ui';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { associationKindLabelKey } from '../lib/edgeModelAssociations';
import {
  buildRelationsDatasheetRows,
  type RelationsDatasheetRow,
} from '../lib/relationsDatasheetRows';

type EdgeModelRelationsDatasheetProps = {
  dataSourceId: string;
  dataSourceName: string;
  dataSourceType: string | null;
  objectName: string;
  objectType: 'TABLE' | 'VIEW';
  physicalRelations: SchemaRelationEdge[];
  associations: EdgeModelAssociation[];
  peerModels: ReadonlyArray<Pick<EdgeModelDefinition, 'id' | 'objectName' | 'labels'>>;
  isLoading?: boolean;
  canEditLogical: boolean;
  isAssociationLocked: (associationId: string) => boolean;
  onEditLogical: (association: EdgeModelAssociation) => void;
  onDeleteLogical: (association: EdgeModelAssociation) => void;
  onDeleteBoth?: (association: EdgeModelAssociation, relation: SchemaRelationEdge) => void;
  onEditPhysical?: (relation: SchemaRelationEdge) => void;
  onPhysicalChanged?: () => void;
};

/** A twin (foreign key plus logical relation) shows as physical, same as the diagram. */
const NATURE_BADGE = {
  logical: { labelKey: 'dataStudio.relation.nature.logical', className: 'bg-teal-50 text-teal-700' },
  physical: { labelKey: 'dataStudio.relation.nature.physical', className: 'bg-violet-50 text-violet-700' },
} as const;

export const EdgeModelRelationsDatasheet: React.FC<EdgeModelRelationsDatasheetProps> = ({
  dataSourceName,
  objectName,
  physicalRelations,
  associations,
  peerModels,
  isLoading = false,
  canEditLogical,
  isAssociationLocked,
  onEditLogical,
  onDeleteLogical,
  onDeleteBoth,
  onEditPhysical,
}) => {
  const t = useOptionalCultureT();
  const asCards = tierUsesCardLayout(useViewportTier(), 'tablet');
  const rows = useMemo(
    () => buildRelationsDatasheetRows({
      objectName,
      physicalRelations,
      associations,
      peerModels,
    }),
    [associations, objectName, peerModels, physicalRelations],
  );

  const rowActions = (row: RelationsDatasheetRow): GridRowActionItem[] => {
    const viewAction = (onClick: () => void): GridRowActionItem => ({
      id: 'view',
      label: t('actions.view'),
      title: interpolateOperationsTemplate(t('dataStudio.relation.list.view'), { name: `\u2068${row.name}\u2069` }),
      icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'view',
      cardLabeled: true,
      onClick,
    });
    if (row.nature === 'physical') {
      return onEditPhysical ? [viewAction(() => onEditPhysical(row.relation))] : [];
    }
    if (!canEditLogical || isAssociationLocked(row.association.id)) {
      return [];
    }
    return [
      viewAction(() => onEditLogical(row.association)),
      {
        id: 'delete',
        label: t('actions.delete'),
        title: interpolateOperationsTemplate(t('dataStudio.relation.list.delete'), { name: `\u2068${row.name}\u2069` }),
        icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
        intent: 'delete',
        cardLabeled: true,
        onClick: () => {
          if (row.nature === 'both' && onDeleteBoth) {
            onDeleteBoth(row.association, row.relation);
            return;
          }
          onDeleteLogical(row.association);
        },
      },
    ];
  };

  const endpoint = (label: string, via?: string) => (
    <span className={cn('text-xs', TEXT_SECONDARY_CLASS)}>
      <bdi dir="ltr" title={label} className={asCards ? 'break-words' : 'block truncate rtl:text-right'}>{label}</bdi>
      {via ? (
        <>
          {' · '}
          {interpolateOperationsTemplate(t('dataStudio.relation.list.via'), { name: `\u2068${via}\u2069` })}
        </>
      ) : null}
    </span>
  );
  // On a card long names wrap instead of being cut.
  const valueCellClassName = asCards ? 'whitespace-normal break-words' : undefined;

  const columns: AppTableGridColumnDef<RelationsDatasheetRow>[] = [
    {
      id: 'name',
      label: t('columns.common.name'),
      isRowHeader: true,
      width: 200,
      card: { role: 'title' },
      cellClassName: valueCellClassName,
      renderCell: (row) => <bdi className={cn('text-xs font-semibold', TEXT_STRONG_CLASS)}>{row.name}</bdi>,
    },
    {
      id: 'kind',
      label: t('dataStudio.relation.kindLabel'),
      width: 130,
      card: { role: 'meta', priority: 1 },
      renderCell: (row) => (
        <span className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t(associationKindLabelKey(row.kind))}</span>
      ),
    },
    {
      id: 'nature',
      label: t('dataStudio.relation.list.nature'),
      width: 100,
      card: { role: 'meta', priority: 2 },
      renderCell: (row) => {
        const badge = NATURE_BADGE[row.nature === 'logical' ? 'logical' : 'physical'];
        return (
          <span className={cn('rounded px-1.5 py-0.5 text-xs font-semibold', badge.className)}>
            {t(badge.labelKey)}
          </span>
        );
      },
    },
    {
      id: 'from',
      label: t('dataStudio.relation.physical.from'),
      card: { role: 'meta', priority: 3 },
      cellClassName: valueCellClassName,
      renderCell: (row) => endpoint(row.fromLabel, row.fromVia),
    },
    {
      id: 'to',
      label: t('dataStudio.relation.physical.to'),
      card: { role: 'meta', priority: 4 },
      cellClassName: valueCellClassName,
      renderCell: (row) => endpoint(row.toLabel, row.toVia),
    },
    {
      id: 'rules',
      label: t('dataStudio.relation.physical.rules'),
      card: { role: 'meta', priority: 5 },
      cellClassName: valueCellClassName,
      renderCell: (row) => (row.cascadeLabel ? (
        <bdi
          dir="ltr"
          title={row.cascadeLabel}
          className={cn('font-mono text-xs', TEXT_SECONDARY_CLASS, asCards ? 'break-words' : 'block truncate')}
        >
          {row.cascadeLabel}
        </bdi>
      ) : (
        <span className={TEXT_MUTED_CLASS}>—</span>
      )),
    },
    {
      id: 'actions',
      label: t('dataStudio.relation.list.actions'),
      width: 80,
      renderCell: (row) => <AppGridRowActions actions={rowActions(row)} />,
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <p className={cn('shrink-0 border-b px-3 py-2 text-xs', BORDER_SUBTLE_CLASS, TEXT_MUTED_CLASS)}>
        <bdi>{dataSourceName}</bdi>
        {' · '}
        {t('dataStudio.relation.list.intro')}
      </p>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <AppTableGrid
          size="xs"
          ariaLabel={t('dataStudio.relation.panel.title')}
          columns={columns}
          rows={rows}
          getRowKey={(row) => row.key}
          isLoading={isLoading}
          loadingMessage={t('dataStudio.relation.panel.loading')}
          isEmpty={!isLoading && rows.length === 0}
          emptyMessage={t('dataStudio.relation.list.empty')}
          getCardRowActions={(row) => rowActions(row as RelationsDatasheetRow)}
          cardActionsMaxVisible={2}
        />
      </div>
    </div>
  );
};
