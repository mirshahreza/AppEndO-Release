import React, { useCallback, useRef } from 'react';
import type { OnMount } from '@monaco-editor/react';
import { Loader2, Play, Sheet, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import {
  AppButton,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS,
  FloatingPanelShell,
  QueryErrorPanel,
  ICON_ACTION_BUTTON_BASE_CLASS,
  ICON_ACTION_CONFIRM_CLASS,
  WorkspaceHorizontalSplitHandle,
  WORKSPACE_SPLIT_PANEL_KEYS,
  useWorkspaceHorizontalSplitPanel,
} from '../../../shared/ui';
import { SURFACE_BG_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { MODELER_FLOATING_PANEL_HEADER_CLASS, MODELER_FLOATING_PANEL_TITLE_CLASS } from '../../../shared/data-studio/modelerChipStyles';
import { pageGuideLocalProps } from '../../../shared/ui/shell/pageGuide/pageGuideChrome';
import { MonacoEditorPanel, setupSqlScriptEditorOnMount, SQL_SCRIPT_MONACO_OPTIONS } from '../../../shared/ui/MonacoEditorPanel';
import { useEdgeModelDatasheetInstance } from '../hooks/useEdgeModelDatasheetInstance';
import type { EdgeModelDatasheetPanelEntry } from '../hooks/useEdgeModelDatasheetManager';
import { EdgeModelDatasheetGrid } from './EdgeModelDatasheetGrid';

const PANEL_BOUNDS = {
  minWidth: 720,
  maxWidth: 1400,
  minHeight: 320,
  maximizeInset: 16,
};

type EdgeModelDatasheetPanelProps = {
  panel: EdgeModelDatasheetPanelEntry;
  onClose: () => void;
  onFocus: () => void;
};

export const EdgeModelDatasheetPanel: React.FC<EdgeModelDatasheetPanelProps> = ({
  panel,
  onClose,
  onFocus,
}) => {
  const t = useOptionalCultureT();
  const sheet = useEdgeModelDatasheetInstance(panel.context);
  const showInitialLoad = sheet.query.isLoading && sheet.rows.length === 0;
  /** Without columns there is no grid to draw: the rows pane shows the failure itself. */
  const hasColumns = sheet.columns.length > 0;
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const commitSqlRef = useRef(sheet.commitSql);
  commitSqlRef.current = sheet.commitSql;
  const sqlHeightSplit = useWorkspaceHorizontalSplitPanel({
    panelKey: WORKSPACE_SPLIT_PANEL_KEYS.dataStudioDatasheetSqlHeight,
    defaultSize: 140,
    minSize: 72,
    maxSize: 360,
    measure: 'leading',
    containerRef: splitContainerRef,
    displayClassName: 'block',
  });

  const handleEditorMount = useCallback<OnMount>((editor, monaco) => {
    setupSqlScriptEditorOnMount(editor, monaco);
    editor.addAction({
      id: 'datasheet.load',
      label: t('dataStudio.datasheet.load'),
      keybindings: [monaco.KeyCode.F5, monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => { commitSqlRef.current(); },
    });
  }, [t]);

  const deleteRow = sheet.pendingDeleteRow;
  const deleteRowKey = deleteRow && !deleteRow.isNew
    ? sheet.pkFields.map((field) => `${field}: ${String((deleteRow.original ?? deleteRow.values)[field] ?? '')}`).join(', ')
    : undefined;

  return (
    <FloatingPanelShell
      open
      onClose={onClose}
      onPointerDown={onFocus}
      title={`\u2068${panel.context.dataSourceName}\u2069 / \u2068${panel.context.row.name}\u2069`}
      titleIcon={<Sheet className="h-3.5 w-3.5 text-emerald-600" />}
      bounds={PANEL_BOUNDS}
      defaultWidth={980}
      defaultHeight={580}
      initialPosition="top-left"
      initialOffset={{
        x: -(panel.cascadeIndex * 24),
        y: panel.cascadeIndex * 24,
      }}
      dragFromHeaderOnly
      enableDrag
      enableResize
      enableMaximize
      zIndex={panel.zOrder}
      borderClassName="border-2 border-emerald-200/80"
      headerClassName={MODELER_FLOATING_PANEL_HEADER_CLASS}
      titleClassName={MODELER_FLOATING_PANEL_TITLE_CLASS}
      headerExtra={(
        <div className="flex items-center justify-end" data-floating-panel-drag-exclude>
          <AppButton
            type="button"
            size="icon-sm"
            className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'h-7 w-7', ICON_ACTION_CONFIRM_CLASS)}
            disabled={sheet.query.isFetching}
            aria-label={t('dataStudio.datasheet.load')}
            title={t('dataStudio.datasheet.loadTitle')}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => { sheet.commitSql(); }}
            {...pageGuideLocalProps(
              t('dataStudio.datasheet.load'),
              t('dataStudio.datasheet.loadHint'),
            )}
          >
            {sheet.query.isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </AppButton>
          <span className={DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS} aria-hidden="true" />
        </div>
      )}
    >
      <div
        ref={splitContainerRef}
        className={cn('flex h-full min-h-0 flex-col overflow-hidden', SURFACE_BG_CLASS, sqlHeightSplit.isResizing && 'select-none')}
      >
        <section
          className="relative flex min-h-0 shrink-0 flex-col overflow-hidden"
          style={{ height: `${sqlHeightSplit.size}px` }}
          data-floating-panel-drag-exclude
        >
          <MonacoEditorPanel
            language="sql"
            value={sheet.draftSql}
            onChange={(value) => sheet.setDraftSql(value ?? '')}
            onMount={handleEditorMount}
            options={SQL_SCRIPT_MONACO_OPTIONS}
          />
          {sheet.sqlError && hasColumns ? (
            <p role="alert" className="absolute inset-x-0 bottom-0 z-10 max-h-full overflow-y-auto bg-rose-50 px-2 py-1 text-xs break-words text-rose-700">
              <bdi>{sheet.sqlError}</bdi>
            </p>
          ) : null}
        </section>
        <WorkspaceHorizontalSplitHandle
          {...sqlHeightSplit.splitHandleProps}
          displayClassName="block"
          title={t('dataStudio.datasheet.resizeHandle')}
        />
        {showInitialLoad ? (
          <p role="status" className={cn('min-h-0 flex-1 px-3 py-6 text-center text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.datasheet.loading')}</p>
        ) : !hasColumns ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {sheet.sqlError ? (
              <div role="alert" className="h-full">
                <QueryErrorPanel
                  className="h-full min-h-40"
                  message={sheet.sqlError}
                  onRetry={() => { void sheet.query.refetch(); }}
                  isRetrying={sheet.query.isFetching}
                />
              </div>
            ) : (
              <p className={cn('px-3 py-6 text-center text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.datasheet.empty')}</p>
            )}
          </div>
        ) : (
          <EdgeModelDatasheetGrid
            columns={sheet.columns}
            rows={sheet.rows}
            pkFields={sheet.pkFields}
            readOnly={sheet.readOnly}
            fieldErrors={sheet.fieldErrors}
            focusCell={sheet.focusCell}
            savingClientId={sheet.savingClientId}
            onClearFocusCell={sheet.clearFocusCell}
            onUpdateCell={sheet.updateCell}
            onLeaveRow={(clientId) => { void sheet.saveRow(clientId); }}
            onSkipSave={sheet.markSkipSave}
            onRemoveRow={sheet.requestDelete}
            scratchClientId={sheet.scratchClientId}
          />
        )}
      </div>
      {deleteRow ? (
        <ConfirmDialogShell
          size="sm"
          title={t('confirmDelete.row.title')}
          icon={<Trash2 className="h-4 w-4" />}
          backdropClassName="!z-[520]"
          onClose={sheet.cancelDelete}
          onConfirm={() => { void sheet.confirmDelete(); }}
          confirmLabel={t('confirmDelete.row.title')}
          isConfirming={sheet.isDeleting}
          confirmingLabel={t('actions.deleting')}
          error={sheet.deleteError}
        >
          <DestructiveConfirmBody
            question={t('confirmDelete.row.question')}
            warning={t('confirmDelete.row.warning')}
            entityName={deleteRowKey}
          />
        </ConfirmDialogShell>
      ) : null}
    </FloatingPanelShell>
  );
};
