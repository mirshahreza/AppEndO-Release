import React, { useEffect, useMemo, useState } from 'react';
import { Check, Code2, Loader2, Play } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS } from '../../../shared/ui/neutralTones';
import { MODELER_FLOATING_PANEL_HEADER_CLASS, MODELER_FLOATING_PANEL_TITLE_CLASS } from '../../../shared/data-studio/modelerChipStyles';
import type { SchemaObjectDependencyItem } from '../../../shared/api/contracts/data-sources/schemaObjectDependencies';
import { assertAlterSchemaSql, assertCreateSchemaSql } from '../../../shared/lib/schemaObjectCreation';
import { cn } from '../../../lib/utils';
import {
  AppButton,
  DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS,
  FloatingPanelShell,
  ICON_ACTION_BUTTON_BASE_CLASS,
  ICON_ACTION_CONFIRM_CLASS,
} from '../../../shared/ui';
import { MonacoEditorPanel, setupSqlScriptEditorOnMount, SQL_SCRIPT_MONACO_OPTIONS } from '../../../shared/ui/MonacoEditorPanel';
import { formatActionError } from '../lib/dialogMessage';
import { DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS } from '../lib/explorerObjectKinds';
import type { SchemaObjectSqlPanelEntry } from '../hooks/useSchemaObjectSqlPanelManager';
import { SchemaObjectDependenciesSection } from './SchemaObjectDependenciesSection';

const PANEL_BOUNDS = {
  minWidth: 640,
  maxWidth: 1200,
  minHeight: 360,
  maximizeInset: 16,
};

const SUCCESS_FEEDBACK_MS = 3000;
const MONACO_OPTIONS = SQL_SCRIPT_MONACO_OPTIONS;

/** The statement check runs in the browser; its English reasons are for developers. */
const statementErrorKey = (error: unknown, isAlterMode: boolean): string => {
  if (error instanceof Error && error.message.includes('too long')) {
    return 'dataStudio.sqlPanel.tooLong';
  }
  return isAlterMode ? 'dataStudio.sqlPanel.alterOnly' : 'dataStudio.sqlPanel.createOnly';
};

type SchemaObjectSqlPanelProps = {
  panel: SchemaObjectSqlPanelEntry;
  isSubmitting: boolean;
  onClose: () => void;
  onFocus: () => void;
  onExecute: (sql: string) => Promise<void>;
  onOpenObject: (item: SchemaObjectDependencyItem) => void;
  resolveObjectHref: (item: SchemaObjectDependencyItem) => string;
  onImportantMessage?: (message: string) => void;
};

export const SchemaObjectSqlPanel: React.FC<SchemaObjectSqlPanelProps> = ({
  panel,
  isSubmitting,
  onClose,
  onFocus,
  onExecute,
  onOpenObject,
  resolveObjectHref,
  onImportantMessage,
}) => {
  const t = useOptionalCultureT();
  const isAlterMode = panel.context.mode === 'alter';
  const readOnly = panel.context.readOnly === true;
  const [sql, setSql] = useState(panel.context.initialSql);
  const [showSuccess, setShowSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSql(panel.context.initialSql);
    setShowSuccess(false);
    setError(null);
  }, [panel.context.initialSql, panel.id]);

  useEffect(() => {
    if (!showSuccess) {
      return;
    }
    const timer = window.setTimeout(() => setShowSuccess(false), SUCCESS_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [showSuccess]);

  const objectKindSingularLabel = t(DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS[panel.context.objectKind]);
  const trimmedSql = sql.trim();
  const canSubmit = Boolean(trimmedSql) && !isSubmitting && !readOnly;

  const panelTitle = useMemo(() => {
    const titleKey = isAlterMode ? 'dataStudio.sqlPanel.alterTitle' : 'dataStudio.sqlPanel.createTitle';
    return interpolateOperationsTemplate(t(titleKey), {
      kind: objectKindSingularLabel.toLowerCase(),
      name: `\u2068${panel.context.objectName}\u2069`,
      source: `\u2068${panel.context.dataSourceName}\u2069`,
    });
  }, [isAlterMode, objectKindSingularLabel, t, panel.context.dataSourceName, panel.context.objectName]);

  const showError = (message: string) => {
    setError(message);
    onImportantMessage?.(message);
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      return;
    }

    setShowSuccess(false);
    setError(null);

    let preparedSql: string;
    try {
      preparedSql = isAlterMode
        ? assertAlterSchemaSql(trimmedSql)
        : assertCreateSchemaSql(trimmedSql);
    } catch (statementError) {
      showError(t(statementErrorKey(statementError, isAlterMode)));
      return;
    }

    try {
      await onExecute(preparedSql);
      setShowSuccess(true);
    } catch (submitError) {
      showError(formatActionError(submitError, t, 'dataStudio.sqlPanel.executeFailed'));
    }
  };

  const executeLabel = t(showSuccess ? 'dataStudio.sqlPanel.executed' : 'dataStudio.sqlPanel.execute');

  return (
    <FloatingPanelShell
      open
      onClose={isSubmitting ? () => undefined : onClose}
      onPointerDown={onFocus}
      title={panelTitle}
      titleIcon={<Code2 className="h-3.5 w-3.5 text-sky-600" />}
      bounds={PANEL_BOUNDS}
      defaultWidth={820}
      defaultHeight={460}
      initialPosition="bottom-right"
      initialOffset={{
        x: panel.cascadeIndex * 24,
        y: panel.cascadeIndex * 24,
      }}
      dragFromHeaderOnly
      enableDrag
      enableResize
      enableMaximize
      zIndex={panel.zOrder}
      borderClassName="border-2 border-sky-200/80"
      headerClassName={MODELER_FLOATING_PANEL_HEADER_CLASS}
      titleClassName={MODELER_FLOATING_PANEL_TITLE_CLASS}
      headerExtra={!readOnly ? (
        <div className="flex items-center justify-end" data-floating-panel-drag-exclude>
          <AppButton
            type="button"
            size="icon-sm"
            className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'h-7 w-7', ICON_ACTION_CONFIRM_CLASS)}
            disabled={!canSubmit}
            aria-label={executeLabel}
            aria-busy={isSubmitting || undefined}
            title={executeLabel}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => { void handleSubmit(); }}
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : showSuccess ? (
              <Check className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </AppButton>
          <span className={DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS} aria-hidden="true" />
        </div>
      ) : undefined}
    >
      <div className={cn('flex h-full min-h-0 flex-col', SURFACE_BG_CLASS)}>
        {error || showSuccess ? (
          <p
            role={error ? 'alert' : 'status'}
            className={cn(
              'max-h-24 shrink-0 overflow-y-auto border-b px-3 py-2 text-start text-xs font-semibold break-words',
              BORDER_DEFAULT_CLASS,
              error ? 'text-rose-600' : 'text-emerald-700',
            )}
          >
            <bdi>{error ?? t('dataStudio.sqlPanel.executedNotice')}</bdi>
          </p>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden sm:flex-row">
          <div className="min-h-0 min-w-0 flex-1">
            <MonacoEditorPanel
              language="sql"
              value={sql}
              onChange={(value) => {
                if (readOnly) {
                  return;
                }
                setSql(value ?? '');
                setShowSuccess(false);
                setError(null);
              }}
              onMount={setupSqlScriptEditorOnMount}
              options={{
                ...MONACO_OPTIONS,
                readOnly,
              }}
            />
          </div>
          {isAlterMode ? (
            <aside className={cn(
              'flex max-h-2/5 w-full shrink-0 flex-col overflow-y-auto border-t px-3 py-3 sm:max-h-none sm:w-80 sm:border-s sm:border-t-0',
              BORDER_DEFAULT_CLASS,
            )}>
              <SchemaObjectDependenciesSection
                dataSourceId={panel.context.dataSourceId}
                objectName={panel.context.objectName}
                objectKind={panel.context.objectKind}
                onOpenObject={onOpenObject}
                resolveObjectHref={resolveObjectHref}
              />
            </aside>
          ) : null}
        </div>
      </div>
    </FloatingPanelShell>
  );
};
