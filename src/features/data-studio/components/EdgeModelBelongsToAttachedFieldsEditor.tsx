import React, { useMemo, useState } from 'react';
import { Languages, Plus, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { EdgeModelColumn, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import {
  AppButton,
  AppTableGrid,
  CreateEditModalShell,
  FieldHintTooltip,
  FormField,
  FormSection,
  NativeButton,
  UiCombobox,
  UiInput,
  type AppTableGridColumnDef,
} from '../../../shared/ui';
import {
  APP_TABLE_GRID_ACTION_CELL_CLASS,
  APP_TABLE_GRID_ACTION_HEADER_CLASS,
  DIALOG_NESTED_BACKDROP_Z_CLASS,
  ICON_ACTION_BUTTON_SM_CLASS,
  ICON_ACTION_DELETE_CLASS,
} from '../../../shared/ui/surfaceClasses';
import {
  buildLocalizedFieldFamilies,
  columnBelongsToLocalizedFamily,
  localeCodeLabel,
  parseLocalizedColumn,
  suggestAttachedFieldAsName,
  toggleAttachedColumnSelection,
  validateRelationAttachedFields,
  type LocalizedFieldFamily,
  type RelationAttachedField,
} from '../lib/belongsToAttachedFields';
import { formatDialogMessage } from '../lib/dialogMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { DialogErrorText, DialogHeaderTitle, useDialogTableChrome } from './DialogParts';

type EdgeModelBelongsToAttachedFieldsEditorProps = {
  foreignKey: string;
  associationAs: string;
  targetModel: Pick<EdgeModelDefinition, 'objectName' | 'labels' | 'columns' | 'primaryKey'>;
  value: ReadonlyArray<RelationAttachedField>;
  onChange: (next: RelationAttachedField[]) => void;
  error?: string | null;
  /** Match sibling FormSection spacing in Column Properties. */
  divided?: boolean;
};

type AttachCatalogRow = {
  sourceColumn: string;
  dataType: string;
  group: string;
  variant: 'culture' | 'locale' | 'plain';
  variantLabel: string;
};

const formatTargetLabel = (
  model: Pick<EdgeModelDefinition, 'objectName' | 'labels'>,
): string => {
  const objectName = model.objectName.trim();
  const title = model.labels.title?.trim() || '';
  if (title && title !== objectName) {
    return `${title} (${objectName})`;
  }
  return objectName || title;
};

const isPrimaryKeyColumn = (
  column: EdgeModelColumn,
  primaryKey: EdgeModelDefinition['primaryKey'],
): boolean => {
  if (column.isPrimaryKey) {
    return true;
  }
  const keys = Array.isArray(primaryKey) ? primaryKey : [primaryKey];
  return keys.includes(column.name);
};

const buildAttachCatalog = (
  columns: ReadonlyArray<EdgeModelColumn>,
  families: ReadonlyArray<LocalizedFieldFamily>,
): AttachCatalogRow[] => {
  const byName = new Map(columns.map((column) => [column.name, column]));
  const rows: AttachCatalogRow[] = [];

  for (const family of families) {
    if (family.cultureColumn) {
      const column = byName.get(family.cultureColumn);
      if (column) {
        rows.push({
          sourceColumn: column.name,
          dataType: column.dataType,
          group: family.label,
          variant: 'culture',
          variantLabel: '',
        });
      }
    }
    for (const name of family.fixedColumns) {
      const column = byName.get(name);
      if (!column) {
        continue;
      }
      const parsed = parseLocalizedColumn(name);
      rows.push({
        sourceColumn: column.name,
        dataType: column.dataType,
        group: family.label,
        variant: 'locale',
        variantLabel: parsed ? localeCodeLabel(parsed.locale) : '',
      });
    }
  }

  for (const column of columns) {
    if (columnBelongsToLocalizedFamily(column.name, families)) {
      continue;
    }
    rows.push({
      sourceColumn: column.name,
      dataType: column.dataType,
      group: '',
      variant: 'plain',
      variantLabel: '',
    });
  }

  return rows;
};

const formatOptionLabel = (row: AttachCatalogRow, byCultureLabel: string): string => {
  if (row.variant === 'culture') {
    return `${row.sourceColumn} · ${row.group} · ${byCultureLabel}`;
  }
  if (row.variant === 'locale') {
    return `${row.sourceColumn} · ${row.group} · ${row.variantLabel}`;
  }
  return `${row.sourceColumn} · ${row.dataType}`;
};

const VariantCell: React.FC<{ row: AttachCatalogRow; byCultureLabel: string }> = ({ row, byCultureLabel }) => {
  if (row.variant === 'culture') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700">
        <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {byCultureLabel}
      </span>
    );
  }
  if (row.variant === 'locale') {
    return (
      <bdi className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>{row.variantLabel}</bdi>
    );
  }
  return <span className={cn('text-xs', TEXT_MUTED_CLASS)} aria-hidden="true">—</span>;
};

export const EdgeModelBelongsToAttachedFieldsEditor: React.FC<
  EdgeModelBelongsToAttachedFieldsEditorProps
> = ({
  foreignKey,
  associationAs,
  targetModel,
  value,
  onChange,
  error = null,
  divided = false,
}) => {
  const t = useOptionalCultureT();
  const byCultureLabel = t('dataStudio.attachedFields.byCulture');
  const tableChrome = useDialogTableChrome();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [draftSource, setDraftSource] = useState('');
  const [draftAs, setDraftAs] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);

  const attachableColumns = useMemo(() => (
    targetModel.columns
      .filter((column) => !isPrimaryKeyColumn(column, targetModel.primaryKey))
      .slice()
      .sort((left, right) => left.name.localeCompare(right.name))
  ), [targetModel]);

  const localizedFamilies = useMemo(
    () => buildLocalizedFieldFamilies(attachableColumns.map((column) => column.name)),
    [attachableColumns],
  );

  const catalog = useMemo(
    () => buildAttachCatalog(attachableColumns, localizedFamilies),
    [attachableColumns, localizedFamilies],
  );
  const catalogByName = useMemo(
    () => new Map(catalog.map((row) => [row.sourceColumn, row])),
    [catalog],
  );

  const selected = useMemo(() => [...value], [value]);
  const selectedSet = useMemo(
    () => new Set(selected.map((item) => item.sourceColumn)),
    [selected],
  );

  const selectedRows = useMemo(
    () => selected
      .map((item) => catalogByName.get(item.sourceColumn))
      .filter((row): row is AttachCatalogRow => Boolean(row)),
    [catalogByName, selected],
  );

  const remainingRows = useMemo(
    () => catalog.filter((row) => !selectedSet.has(row.sourceColumn)),
    [catalog, selectedSet],
  );

  const remainingItems = useMemo(
    () => remainingRows.map((row) => ({
      id: row.sourceColumn,
      textValue: formatOptionLabel(row, byCultureLabel),
    })),
    [byCultureLabel, remainingRows],
  );

  const asBySource = useMemo(
    () => new Map(selected.map((item) => [item.sourceColumn, item.as])),
    [selected],
  );

  const removeColumn = (columnName: string) => {
    onChange(selected.filter((item) => item.sourceColumn !== columnName));
  };

  const updateAsName = (sourceColumn: string, nextAs: string) => {
    onChange(selected.map((item) => (
      item.sourceColumn === sourceColumn
        ? { ...item, as: nextAs }
        : item
    )));
  };

  const openAddDialog = () => {
    if (remainingRows.length === 0) {
      return;
    }
    const first = remainingRows[0];
    setDraftSource(first.sourceColumn);
    setDraftAs(suggestAttachedFieldAsName(foreignKey, first.sourceColumn));
    setDraftError(null);
    setAddDialogOpen(true);
  };

  const closeAddDialog = () => {
    setAddDialogOpen(false);
    setDraftSource('');
    setDraftAs('');
    setDraftError(null);
  };

  const commitDraft = () => {
    const source = draftSource.trim();
    if (!source || !catalogByName.has(source)) {
      setDraftError(t('dataStudio.attachedFields.error.sourceRequired'));
      return;
    }
    const asName = draftAs.trim() || suggestAttachedFieldAsName(foreignKey, source);
    const nextNames = toggleAttachedColumnSelection(
      selected.map((item) => item.sourceColumn),
      source,
      true,
      { families: localizedFamilies },
    );
    const prevBySource = new Map(selected.map((item) => [item.sourceColumn, item]));
    const nextFields = nextNames.map((name) => (
      name === source
        ? { sourceColumn: name, as: asName }
        : (prevBySource.get(name) ?? {
          sourceColumn: name,
          as: suggestAttachedFieldAsName(foreignKey, name),
        })
    ));
    const validationError = validateRelationAttachedFields(nextFields, foreignKey);
    if (validationError) {
      setDraftError(formatDialogMessage(t, validationError));
      return;
    }
    onChange(nextFields);
    closeAddDialog();
  };

  const canAdd = remainingRows.length > 0 && catalog.length > 0 && !addDialogOpen;

  const columns = useMemo((): AppTableGridColumnDef<AttachCatalogRow>[] => [
    {
      id: 'sourceColumn',
      label: t('dataStudio.attachedFields.source'),
      isRowHeader: true,
      sort: false,
      renderCell: (row) => (
        <bdi className={cn('font-mono text-xs font-semibold', TEXT_STRONG_CLASS)}>{row.sourceColumn}</bdi>
      ),
    },
    {
      id: 'variant',
      label: t('dataStudio.attachedFields.language'),
      width: 120,
      sort: false,
      renderCell: (row) => <VariantCell row={row} byCultureLabel={byCultureLabel} />,
    },
    {
      id: 'as',
      label: (
        <span className="inline-flex items-center gap-0.5">
          {t('dataStudio.attachedFields.outputName')}
          <FieldHintTooltip
            label={t('dataStudio.attachedFields.outputName')}
            hint={t('dataStudio.attachedFields.outputNameHint')}
          />
        </span>
      ),
      sort: false,
      renderCell: (row) => (
        <UiInput
          size="sm"
          autoDir={false}
          dir="ltr"
          value={asBySource.get(row.sourceColumn) ?? ''}
          className="w-full min-w-0 font-mono"
          placeholder={suggestAttachedFieldAsName(foreignKey, row.sourceColumn)}
          ariaLabel={interpolateOperationsTemplate(t('dataStudio.attachedFields.outputNameFor'), { name: row.sourceColumn })}
          onChange={(event) => updateAsName(row.sourceColumn, event.target.value)}
        />
      ),
    },
    {
      id: 'actions',
      label: '',
      width: 44,
      headerClassName: APP_TABLE_GRID_ACTION_HEADER_CLASS,
      cellClassName: APP_TABLE_GRID_ACTION_CELL_CLASS,
      sort: false,
      filter: false,
      renderCell: (row) => (
        <NativeButton
          type="button"
          className={cn(ICON_ACTION_BUTTON_SM_CLASS, ICON_ACTION_DELETE_CLASS)}
          aria-label={interpolateOperationsTemplate(t('dataStudio.attachedFields.removeNamed'), { name: row.sourceColumn })}
          onClick={() => removeColumn(row.sourceColumn)}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </NativeButton>
      ),
    },
  ], [asBySource, byCultureLabel, foreignKey, t]);

  return (
    <FormSection
      title={t('dataStudio.attachedFields.title')}
      divided={divided}
      headerExtra={(
        <AppButton
          type="button"
          intent="secondary"
          size="sm"
          disabled={!canAdd}
          onClick={openAddDialog}
        >
          <Plus className="h-3.5 w-3.5" />
          {t('dataStudio.attachedFields.add')}
        </AppButton>
      )}
    >
      <div className="flex flex-col gap-2">
        <p className={cn('ps-1 text-xs', TEXT_SECONDARY_CLASS)}>
          {formatDialogMessage(t, {
            key: 'dataStudio.attachedFields.intro',
            params: { name: formatTargetLabel(targetModel) },
          })}
        </p>

        {selectedRows.length > 0 ? (
          <AppTableGrid
            chrome="hero"
            size="xs"
            ariaLabel={t('dataStudio.attachedFields.title')}
            scrollOwner="panel"
            stickyHeader={false}
            columns={columns}
            rows={selectedRows}
            getRowKey={(row) => row.sourceColumn}
            {...tableChrome}
            getCardRowActions={(row) => [{
              id: 'remove',
              label: interpolateOperationsTemplate(t('dataStudio.attachedFields.removeNamed'), { name: (row as AttachCatalogRow).sourceColumn }),
              icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
              intent: 'delete',
              cardLabeled: true,
              onClick: () => removeColumn((row as AttachCatalogRow).sourceColumn),
            }]}
          />
        ) : (
          <p className={cn('ps-1 text-xs', TEXT_SECONDARY_CLASS)}>
            {catalog.length === 0
              ? t('dataStudio.attachedFields.noColumns')
              : t('dataStudio.attachedFields.empty')}
          </p>
        )}

        {error ? (
          <DialogErrorText className="ps-1">{error}</DialogErrorText>
        ) : null}
      </div>

      {addDialogOpen ? (
        <CreateEditModalShell
          size="sm"
          ariaLabel={t('dataStudio.attachedFields.addTitle')}
          title={<DialogHeaderTitle icon={Plus} title={t('dataStudio.attachedFields.addTitle')} />}
          subtitle={<bdi dir="ltr" className="font-mono">{`${foreignKey} → ${associationAs}`}</bdi>}
          onClose={closeAddDialog}
          onBackdropClick={closeAddDialog}
          backdropClassName={DIALOG_NESTED_BACKDROP_Z_CLASS}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" onClick={closeAddDialog}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton
                intent="primary"
                size="sm"
                disabled={!draftSource.trim()}
                onClick={commitDraft}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('dataStudio.attachedFields.add')}
              </AppButton>
            </>
          )}
        >
          <div className="flex flex-col gap-3">
            <FormField
              label={t('dataStudio.attachedFields.source')}
              hint={t('dataStudio.attachedFields.sourceHint')}
              error={draftError && !draftSource.trim() ? draftError : null}
            >
              <UiCombobox
                size="sm"
                autoDir={false}
                dir={draftSource ? 'ltr' : undefined}
                value={draftSource}
                items={remainingItems}
                ariaLabel={t('dataStudio.attachedFields.source')}
                placeholder={t('dataStudio.attachedFields.sourcePlaceholder')}
                onChange={(event) => {
                  const next = event.target.value;
                  setDraftSource(next);
                  setDraftError(null);
                  if (next) {
                    setDraftAs(suggestAttachedFieldAsName(foreignKey, next));
                  }
                }}
              />
            </FormField>
            <FormField
              label={t('dataStudio.attachedFields.outputName')}
              hint={t('dataStudio.attachedFields.outputNameHint')}
              error={draftError && draftSource.trim() ? draftError : null}
            >
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                value={draftAs}
                className="w-full min-w-0 font-mono"
                placeholder={draftSource
                  ? suggestAttachedFieldAsName(foreignKey, draftSource)
                  : 'output_name'}
                ariaLabel={t('dataStudio.attachedFields.outputName')}
                onChange={(event) => {
                  setDraftAs(event.target.value);
                  setDraftError(null);
                }}
              />
            </FormField>
          </div>
        </CreateEditModalShell>
      ) : null}
    </FormSection>
  );
};
