import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { OnMount } from '@monaco-editor/react';
import { FileSpreadsheet, FileText, Play, Redo2, Save, Sparkles, Undo2, Waypoints } from 'lucide-react';
import { useCultureT } from '../../core/culture/CultureContext';
import { exportDesignerData } from '../../domain/component-designer/designerDataExport';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_SINGLE_ROW_CLASS,
  ToolbarActionGroup,
  type ToolbarActionItem,
  WorkspaceHorizontalSplitHandle,
  showAppFeedbackToast,
  useWorkspaceHorizontalSplitPanel,
  WORKSPACE_SPLIT_PANEL_KEYS,
} from '../../shared/ui';
import { cn } from '../../lib/utils';
import { MonacoEditorPanel, setupSqlScriptEditorOnMount, SQL_SCRIPT_MONACO_OPTIONS } from '../../shared/ui/MonacoEditorPanel';
import { DataSourceQueryResultView } from '../../shared/data-sources/DataSourceQueryResultView';
import { getSqlConsoleResultRecords, sqlConsoleResultExportFilename } from './sqlConsoleResultExport';
import type { SqlConsoleTab } from './sqlConsoleTabTypes';
import type { ExecuteDataSourceQueryResult } from '../../shared/api/contracts/data-sources/executeQuery';
import { SqlConsoleAiPanel } from './SqlConsoleAiPanel';
import { SqlConsoleSampleList } from './SqlConsoleSampleList';
import { buildSqlConsoleSampleQueries } from './sqlConsoleSampleQueries';
import { useAiSettingsQuery } from '../../shared/api/queries/aiModels';
import { isAiGloballyEnabled } from '../../shared/lib/aiAccess';

type SqlConsoleEditor = Parameters<OnMount>[0];

type SqlConsoleDocumentProps = {
  tab: SqlConsoleTab;
  dataSourceType?: string | null;
  canExplain: boolean;
  canRun: boolean;
  onSqlChange: (sql: string) => void;
  onRun: () => void;
  onExplain: () => void;
  onSave: () => void;
  onApplySample: (sql: string) => void;
  onRunSuggestedSql: (sql: string, allowWrite: boolean) => Promise<ExecuteDataSourceQueryResult | null>;
};

export const SqlConsoleDocument: React.FC<SqlConsoleDocumentProps> = ({
  tab,
  dataSourceType = null,
  canExplain,
  canRun,
  onSqlChange,
  onRun,
  onExplain,
  onSave,
  onApplySample,
  onRunSuggestedSql,
}) => {
  const t = useCultureT();
  const editorRef = useRef<SqlConsoleEditor | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'xlsx' | 'csv' | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const aiSettingsQuery = useAiSettingsQuery();
  const showAi = isAiGloballyEnabled(aiSettingsQuery.data?.enabled);
  const resultRows = useMemo(() => getSqlConsoleResultRecords(tab.result), [tab.result]);
  const sampleQueries = useMemo(() => buildSqlConsoleSampleQueries(dataSourceType), [dataSourceType]);
  const showSamples = !tab.result && !tab.error && !tab.isRunning && sampleQueries.length > 0;
  const hasExecutedQuery = tab.result !== null && !tab.isRunning;
  const canExportResults = resultRows.length > 0 && !tab.isRunning && !exportingFormat;
  const editorHeightSplit = useWorkspaceHorizontalSplitPanel({
    panelKey: WORKSPACE_SPLIT_PANEL_KEYS.sqlConsoleEditorHeight,
    defaultSize: 240,
    minSize: 120,
    maxSize: 640,
    measure: 'leading',
    containerRef: splitContainerRef,
    displayClassName: 'block',
  });

  const syncUndoRedo = useCallback((instance?: SqlConsoleEditor | null) => {
    const model = (instance ?? editorRef.current)?.getModel();
    setCanUndo(Boolean(model?.canUndo()));
    setCanRedo(Boolean(model?.canRedo()));
  }, []);

  const handleUndo = useCallback(() => {
    editorRef.current?.trigger('sql-console', 'undo', undefined);
    syncUndoRedo();
  }, [syncUndoRedo]);

  const handleRedo = useCallback(() => {
    editorRef.current?.trigger('sql-console', 'redo', undefined);
    syncUndoRedo();
  }, [syncUndoRedo]);

  const handleEditorMount = useCallback<OnMount>((editor, monaco) => {
    editorRef.current = editor;
    setupSqlScriptEditorOnMount(editor, monaco);
    editor.addAction({
      id: 'sql-console.execute',
      label: t('sqlConsole.toolbar.run'),
      keybindings: [monaco.KeyCode.F5, monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => { onRunRef.current(); },
    });
    editor.onDidChangeModelContent(() => syncUndoRedo(editor));
    syncUndoRedo(editor);
  }, [syncUndoRedo, t]);

  const handleExportResults = useCallback(async (format: 'xlsx' | 'csv') => {
    if (resultRows.length === 0 || exportingFormat) {
      return;
    }
    setExportingFormat(format);
    try {
      await exportDesignerData({
        format,
        rows: resultRows,
        filename: sqlConsoleResultExportFilename(tab.name),
      });
      showAppFeedbackToast(t(format === 'xlsx' ? 'sqlConsole.export.excelDownloaded' : 'sqlConsole.export.csvDownloaded'), { type: 'success' });
    } catch (error) {
      showAppFeedbackToast(error instanceof Error ? error.message : t('sqlConsole.export.failed'), { type: 'error' });
    } finally {
      setExportingFormat(null);
    }
  }, [exportingFormat, resultRows, t, tab.name]);

  const toolbarActions: ToolbarActionItem[] = [
    {
      id: 'undo',
      label: t('sqlConsole.toolbar.undo'),
      title: t('sqlConsole.toolbar.undoTitle'),
      guideHint: t('sqlConsole.toolbar.undoGuide'),
      icon: <Undo2 className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden />,
      intent: 'utility',
      disabled: !canUndo,
      onClick: handleUndo,
      priority: 'low',
      group: 'history',
    },
    {
      id: 'redo',
      label: t('sqlConsole.toolbar.redo'),
      title: t('sqlConsole.toolbar.redoTitle'),
      guideHint: t('sqlConsole.toolbar.redoGuide'),
      icon: <Redo2 className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden />,
      intent: 'utility',
      disabled: !canRedo,
      onClick: handleRedo,
      priority: 'low',
      group: 'history',
    },
    ...(hasExecutedQuery ? [
      {
        id: 'export-excel',
        label: t('sqlConsole.toolbar.exportExcel'),
        icon: <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />,
        intent: 'utility' as const,
        disabled: !canExportResults,
        loading: exportingFormat === 'xlsx',
        onClick: () => { void handleExportResults('xlsx'); },
        priority: 'low' as const,
        group: 'export',
      },
      {
        id: 'export-csv',
        label: t('sqlConsole.toolbar.exportCsv'),
        icon: <FileText className="h-3.5 w-3.5" aria-hidden />,
        intent: 'utility' as const,
        disabled: !canExportResults,
        loading: exportingFormat === 'csv',
        onClick: () => { void handleExportResults('csv'); },
        priority: 'low' as const,
        group: 'export',
      },
    ] : []),
    ...(canExplain ? [{
      id: 'explain',
      label: t('sqlConsole.toolbar.explain'),
      title: t('sqlConsole.toolbar.explainTitle'),
      icon: <Waypoints className="h-3.5 w-3.5" aria-hidden />,
      intent: 'secondary' as const,
      disabled: !canRun,
      onClick: onExplain,
      priority: 'high' as const,
    }] : []),
    ...(showAi ? [{
      id: 'assistant',
      label: t('sqlConsole.toolbar.assistant'),
      title: t(aiOpen ? 'sqlConsole.toolbar.hideAi' : 'sqlConsole.toolbar.showAi'),
      icon: <Sparkles className="h-3.5 w-3.5" aria-hidden />,
      intent: aiOpen ? 'toggle-on' as const : 'toggle-off' as const,
      onClick: () => setAiOpen((open) => !open),
      priority: 'high' as const,
    }] : []),
    {
      id: 'save',
      label: t('actions.save'),
      title: t('sqlConsole.toolbar.saveTitle'),
      icon: <Save className="h-3.5 w-3.5" aria-hidden />,
      intent: 'secondary',
      onClick: onSave,
      priority: 'high',
    },
    {
      id: 'run',
      label: t('sqlConsole.toolbar.run'),
      title: t('sqlConsole.toolbar.runTitle'),
      icon: <Play className="h-3.5 w-3.5" aria-hidden />,
      intent: 'primary',
      disabled: !canRun,
      onClick: onRun,
      priority: 'always',
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-1">
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Editor toolbar: one action group (edit tools → secondary → Run last), one row at every width. */}
      <div className={cn(PAGE_TOOLBAR_SINGLE_ROW_CLASS, 'relative z-20 min-w-0 flex-row items-center justify-end gap-3 py-0')}>
        <div className={cn(PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS, 'w-full')}>
          <ToolbarActionGroup ariaLabel={t('sqlConsole.toolbar.ariaLabel')} actions={toolbarActions} />
        </div>
      </div>

      <div
        ref={splitContainerRef}
        className={cn('flex min-h-0 min-w-0 flex-1 flex-col', editorHeightSplit.isResizing && 'select-none')}
      >
        <section
          className="min-h-0 shrink-0 overflow-hidden"
          style={{ height: `${editorHeightSplit.size}px` }}
        >
          <MonacoEditorPanel
            language="sql"
            value={tab.sql}
            onChange={(value) => onSqlChange(value ?? '')}
            onMount={handleEditorMount}
            options={SQL_SCRIPT_MONACO_OPTIONS}
          />
        </section>

        <WorkspaceHorizontalSplitHandle
          {...editorHeightSplit.splitHandleProps}
          displayClassName="block"
          title={t('sqlConsole.editor.resizeHandle')}
        />

        <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {showSamples ? (
            <SqlConsoleSampleList samples={sampleQueries} onPick={onApplySample} />
          ) : (
            <DataSourceQueryResultView
              result={tab.result}
              error={tab.error}
              isSubmitting={tab.isRunning}
              idleMessage=""
            />
          )}
        </section>
      </div>
    </div>
      {showAi && aiOpen ? (
        <SqlConsoleAiPanel
          dataSourceId={tab.dataSourceId}
          dataSourceType={dataSourceType}
          sql={tab.sql}
          onRunSuggestedSql={onRunSuggestedSql}
        />
      ) : null}
    </div>
  );
};
