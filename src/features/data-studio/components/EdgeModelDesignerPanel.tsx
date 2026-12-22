import React, { useCallback, useMemo, useState } from 'react';
import {
  Clock3,
  FileUp,
  ImagePlus,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  TableProperties,
  UserRoundPen,
} from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { useDataSourceObjectRelationsQuery } from '../../../shared/api/queries/data-sources';
import {
  buildOutboundForeignKeyMap,
  formatForeignKeyTargetLabel,
} from '../../../shared/lib/edgeModelForeignKeys';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  AppSplitButton,
  AppButton,
  FloatingPanelShell,
  QueryErrorPanel,
  SplitButtonMenuItem,
  UiTooltip,
} from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, BORDER_SUBTLE_CLASS, SURFACE_BG_CLASS } from '../../../shared/ui/neutralTones';
import { MODELER_FLOATING_PANEL_HEADER_CLASS, MODELER_FLOATING_PANEL_TITLE_CLASS } from '../../../shared/data-studio/modelerChipStyles';
import { EdgeModelDesignerDatasheet } from './EdgeModelDesignerDatasheet';
import { EdgeModelColumnNamePromptDialog } from './EdgeModelColumnNamePromptDialog';
import {
  buildFileColumnPresetSpecs,
  buildImageColumnPresetSpecs,
  buildRecordAuditColumnPresetSpecs,
  buildSetAuditColumnPresetSpecs,
} from '../lib/edgeModelColumnPresets';
import { resolveEdgeModelImportType } from '../lib/explorerObjectKinds';
import { useEdgeModelDesignerInstance } from '../hooks/useEdgeModelDesignerInstance';
import type { EdgeModelDesignerPanelEntry } from '../hooks/useEdgeModelDesignerManager';

const PANEL_BOUNDS = {
  minWidth: 720,
  maxWidth: 1400,
  minHeight: 320,
  maximizeInset: 16,
};

type ColumnNamePromptKind = 'image' | 'file' | 'set-audit';

const COLUMN_NAME_PROMPT = {
  image: {
    icon: ImagePlus,
    keyPrefix: 'dataStudio.columnPreset.image',
    exampleName: 'profile_pic',
    buildSpecs: buildImageColumnPresetSpecs,
  },
  file: {
    icon: FileUp,
    keyPrefix: 'dataStudio.columnPreset.file',
    exampleName: 'attachment',
    buildSpecs: buildFileColumnPresetSpecs,
  },
  'set-audit': {
    icon: UserRoundPen,
    keyPrefix: 'dataStudio.columnPreset.setAudit',
    exampleName: 'price_update',
    buildSpecs: buildSetAuditColumnPresetSpecs,
  },
} as const;

type EdgeModelDesignerPanelProps = {
  panel: EdgeModelDesignerPanelEntry;
  onClose: () => void;
  onFocus: () => void;
};

export const EdgeModelDesignerPanel: React.FC<EdgeModelDesignerPanelProps> = ({
  panel,
  onClose,
  onFocus,
}) => {
  const designer = useEdgeModelDesignerInstance(panel.context);
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const [focusColumnIndex, setFocusColumnIndex] = useState<number | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [namePromptKind, setNamePromptKind] = useState<ColumnNamePromptKind | null>(null);

  const model = designer.model;
  const readOnly = model?.readOnly ?? false;
  const isBusy = designer.isSaving || designer.isRefreshing;
  const lockText = t('dataStudio.modeler.controlPlaneLock');
  const objectType = model?.objectType
    ?? resolveEdgeModelImportType(panel.context.row.objectKind)
    ?? 'TABLE';
  const relationsQuery = useDataSourceObjectRelationsQuery(
    panel.context.dataSourceId,
    objectType,
    panel.context.row.name,
    Boolean(panel.context.dataSourceId && panel.context.row.name),
  );

  const foreignKeyTargets = useMemo(() => {
    const map = new Map<string, string>();
    const relations = relationsQuery.data?.relations ?? [];
    const outbound = buildOutboundForeignKeyMap(panel.context.row.name, relations);
    outbound.forEach((target, columnName) => {
      map.set(columnName, formatForeignKeyTargetLabel(target));
    });
    return map;
  }, [panel.context.row.name, relationsQuery.data?.relations]);

  const requestFocusColumn = useCallback((index: number) => {
    setFocusColumnIndex(index);
    setFocusNonce((current) => current + 1);
  }, []);

  const applyPresetSpecs = useCallback((
    specs: ReturnType<typeof buildImageColumnPresetSpecs>,
  ) => {
    const firstAddedIndex = designer.addPresetColumns(specs);
    if (firstAddedIndex != null) {
      requestFocusColumn(firstAddedIndex);
    }
  }, [designer.addPresetColumns, requestFocusColumn]);

  const handleAddBlankColumn = useCallback(() => {
    const nextIndex = designer.addBlankColumn();
    if (nextIndex != null) {
      requestFocusColumn(nextIndex);
    }
    setIsAddMenuOpen(false);
  }, [designer.addBlankColumn, requestFocusColumn]);

  const handleFocusColumnHandled = useCallback(() => {
    setFocusColumnIndex(null);
  }, []);

  const openNamePrompt = useCallback((kind: ColumnNamePromptKind) => {
    setIsAddMenuOpen(false);
    setNamePromptKind(kind);
  }, []);

  const handleAddRecordAudit = useCallback(() => {
    setIsAddMenuOpen(false);
    applyPresetSpecs(buildRecordAuditColumnPresetSpecs(designer.dialect));
  }, [applyPresetSpecs, designer.dialect]);

  const handleNamePromptSubmit = useCallback((name: string) => {
    if (namePromptKind) {
      applyPresetSpecs(COLUMN_NAME_PROMPT[namePromptKind].buildSpecs(name, designer.dialect));
    }

    setNamePromptKind(null);
  }, [applyPresetSpecs, designer.dialect, namePromptKind]);

  const namePromptConfig = namePromptKind ? COLUMN_NAME_PROMPT[namePromptKind] : null;

  return (
    <FloatingPanelShell
      open
      onClose={onClose}
      onPointerDown={onFocus}
      title={interpolateOperationsTemplate(t('dataStudio.tableDesigner.title'), {
        source: `\u2068${panel.context.dataSourceName}\u2069`,
        name: `\u2068${panel.context.row.name}\u2069`,
        count: designer.draftColumns.length.toLocaleString(locale),
      })}
      titleIcon={<TableProperties className="h-3.5 w-3.5 text-indigo-600" />}
      bounds={PANEL_BOUNDS}
      defaultWidth={960}
      defaultHeight={560}
      initialPosition="top-left"
      initialOffset={{
        // `x` is CSS `right` offset — negative cascade nudges stacked panels rightward.
        x: -(panel.cascadeIndex * 24),
        y: panel.cascadeIndex * 24,
      }}
      dragFromHeaderOnly
      enableDrag
      enableResize
      enableMaximize
      zIndex={panel.zOrder}
      borderClassName={cn('border-2', BORDER_DEFAULT_CLASS)}
      headerClassName={MODELER_FLOATING_PANEL_HEADER_CLASS}
      titleClassName={MODELER_FLOATING_PANEL_TITLE_CLASS}
    >
      <div className={cn('flex h-full min-h-0 flex-col', SURFACE_BG_CLASS)}>
        <div
          className={cn('flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-2 py-1.5', BORDER_DEFAULT_CLASS)}
          data-floating-panel-drag-exclude
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {!readOnly ? (
              <AppSplitButton
                intent="secondary"
                size="sm"
                className="shrink-0"
                icon={<Plus className="h-3 w-3" />}
                label={t('crudSet.columns.add')}
                disabled={!model || isBusy}
                isOpen={isAddMenuOpen}
                onOpenChange={setIsAddMenuOpen}
                onPrimaryClick={handleAddBlankColumn}
                triggerAriaLabel={t('crudSet.columns.add')}
                menuAriaLabel={t('dataStudio.tableDesigner.moreColumns')}
                menuFixed
                menuAlign="start"
                menuClassName="min-w-[12.5rem]"
              >
                <SplitButtonMenuItem
                  icon={<ImagePlus className="h-3.5 w-3.5 shrink-0 text-violet-600" />}
                  onClick={() => openNamePrompt('image')}
                >
                  {t('dataStudio.columnPreset.image.title')}
                </SplitButtonMenuItem>
                <SplitButtonMenuItem
                  icon={<FileUp className="h-3.5 w-3.5 shrink-0 text-sky-600" />}
                  onClick={() => openNamePrompt('file')}
                >
                  {t('dataStudio.columnPreset.file.title')}
                </SplitButtonMenuItem>
                <SplitButtonMenuItem
                  icon={<Clock3 className="h-3.5 w-3.5 shrink-0 text-amber-600" />}
                  onClick={handleAddRecordAudit}
                >
                  {t('dataStudio.tableDesigner.addRecordAudit')}
                </SplitButtonMenuItem>
                <SplitButtonMenuItem
                  icon={<UserRoundPen className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                  onClick={() => openNamePrompt('set-audit')}
                >
                  {t('dataStudio.columnPreset.setAudit.title')}
                </SplitButtonMenuItem>
              </AppSplitButton>
            ) : (
              <span />
            )}
            {designer.isControlPlaneObject ? (
              <UiTooltip
                className="inline-flex shrink-0 cursor-default text-amber-500 outline-none"
                aria-label={lockText}
                contentClassName="z-[9999] max-w-[18rem] px-3 py-2 text-start text-xs leading-snug"
                content={lockText}
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              </UiTooltip>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            {!readOnly ? (
              <AppButton
                intent="primary"
                size="sm"
                disabled={!model || !designer.isDirty || isBusy || designer.draftColumns.length === 0}
                onClick={() => { void designer.saveDesigner(); }}
              >
                {designer.isSaving
                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  : <Save className="h-3.5 w-3.5" />}
                {t(designer.isSaving ? 'actions.saving' : 'actions.save')}
              </AppButton>
            ) : null}
            <AppButton
              intent="utility"
              size="sm"
              disabled={!model || isBusy}
              onClick={() => { void designer.refreshFromDatabase(); }}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', designer.isRefreshing && 'animate-spin')} />
              {t('dataStudio.tableDesigner.sync')}
            </AppButton>
          </div>
        </div>
        {designer.toast ? (
          <p
            role={designer.toast.type === 'error' ? 'alert' : 'status'}
            className={cn(
              'shrink-0 border-b px-3 py-2 text-start text-xs font-semibold break-words',
              BORDER_SUBTLE_CLASS,
              designer.toast.type === 'error' ? 'text-rose-600' : 'text-emerald-700',
            )}
          >
            <bdi>{designer.toast.text}</bdi>
          </p>
        ) : null}
        {designer.loadError ? (
          <QueryErrorPanel
            className="h-auto flex-1"
            message={designer.loadError}
            onRetry={designer.retryLoad}
            isRetrying={designer.isRetryingLoad}
          />
        ) : (
          <EdgeModelDesignerDatasheet
            columns={designer.draftColumns}
            foreignKeyTargets={foreignKeyTargets}
            nativeTypeOptions={designer.nativeTypeOptions}
            readOnly={readOnly}
            isStructuralColumnLocked={designer.isStructuralColumnLocked}
            isLoading={designer.isLoading}
            focusColumnIndex={focusColumnIndex}
            focusNonce={focusNonce}
            onFocusColumnHandled={handleFocusColumnHandled}
            onUpdateColumn={designer.updateColumn}
            onRemoveColumn={designer.removeColumn}
            onAddBlankColumn={handleAddBlankColumn}
          />
        )}
      </div>

      {namePromptConfig ? (
        <EdgeModelColumnNamePromptDialog
          open
          icon={namePromptConfig.icon}
          title={t(`${namePromptConfig.keyPrefix}.title`)}
          subtitle={t(`${namePromptConfig.keyPrefix}.subtitle`)}
          fieldLabel={t(`${namePromptConfig.keyPrefix}.fieldLabel`)}
          placeholder={interpolateOperationsTemplate(
            t('dataStudio.columnPreset.placeholder'),
            { name: namePromptConfig.exampleName },
          )}
          exampleName={namePromptConfig.exampleName}
          confirmLabel={t('dataStudio.columnPreset.confirm')}
          buildPreviewNames={(name) => (
            namePromptConfig.buildSpecs(name, designer.dialect).map((spec) => spec.name)
          )}
          onClose={() => setNamePromptKind(null)}
          onSubmit={handleNamePromptSubmit}
        />
      ) : null}
    </FloatingPanelShell>
  );
};
