import React, { Suspense, lazy } from 'react';
import { Loader2, ScrollText, X } from 'lucide-react';
import { AppButton, CreateEditModalShell, QueryErrorPanel } from '../../../shared/ui';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { parseLogParts } from '../utils/parseLogParts';
import type { LogsPageModel } from '../hooks/useLogsPage';
import { cn } from '../../../lib/utils';
import { useMonacoTheme } from '../../../shared/theme/colorMode';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';
import { loadMonacoEditorReactModule } from '../../../shared/ui/monacoEditorReactLoader';

type LogDetailModalProps = {
  page: LogsPageModel;
};

const Editor = lazy(loadMonacoEditorReactModule);

const LogFacts: React.FC<{ log: NonNullable<LogsPageModel['selectedLog']> }> = ({ log }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const { folder, functionName, key } = parseLogParts(log.context, log.message);
  const facts: Array<{ label: string; value: string | null | undefined }> = [
    { label: t('columns.common.actor'), value: log.actor },
    { label: t('columns.common.folder'), value: folder },
    { label: t('columns.common.function'), value: functionName },
    { label: t('columns.common.key'), value: key },
    { label: t('columns.common.time'), value: log.timestamp },
    {
      label: t('columns.common.duration'),
      value: log.durationMs === null
        ? null
        : interpolateOperationsTemplate(t(operationsKey('common.ms')), { count: log.durationMs.toLocaleString(locale) }),
    },
    {
      label: t('columns.common.success'),
      value: log.callSuccess === null ? null : t(log.callSuccess ? 'grid.boolean.yes' : 'grid.boolean.no'),
    },
    { label: t('logs.list.level'), value: log.level },
    { label: t('columns.common.context'), value: log.context },
    { label: t(operationsKey('logs.detail.failureReason')), value: log.failureReason },
  ];

  return (
    <dl className="flex shrink-0 flex-wrap gap-x-5 gap-y-1 text-xs">
      {facts.filter((fact) => fact.value && fact.value !== '-').map((fact) => (
        <div key={fact.label} className="flex min-w-0 max-w-full items-baseline gap-1.5">
          <dt className={cn('shrink-0', TEXT_MUTED_CLASS)}>{fact.label}</dt>
          <dd className={cn('min-w-0 font-semibold [overflow-wrap:anywhere]', TEXT_DEFAULT_CLASS)}>
            <bdi>{fact.value}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
};

export const LogDetailModal: React.FC<LogDetailModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  const monacoTheme = useMonacoTheme();

  if (!page.isDetailLoading && !page.selectedLog && !page.isDetailFailed) {
    return null;
  }

  const title = page.selectedLog ? page.detailHeaderMessage : t(operationsKey('logs.detailTitle'));

  return (
    <CreateEditModalShell
      size="maximized"
      shellClassName={page.selectedLog || page.isDetailLoading ? undefined : CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
      onClose={page.closeLogDetail}
      onBackdropClick={page.closeLogDetail}
      ariaLabel={t(operationsKey('logs.detailTitle'))}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <ScrollText className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          <bdi className="truncate" title={title}>{title}</bdi>
        </span>
      )}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      bodyClassName="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
      footer={(
        <AppButton intent="cancel" size="sm" onClick={page.closeLogDetail}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      {page.isDetailLoading ? (
        <div className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t(operationsKey('common.loadingDetail'))}
        </div>
      ) : page.selectedLog ? (
        <>
          <LogFacts log={page.selectedLog} />
          <div dir="ltr" className={cn('min-h-[12rem] flex-1 overflow-hidden rounded-md border', BORDER_DEFAULT_CLASS)}>
            <Suspense fallback={<div className={cn('flex h-full items-center justify-center text-xs', TEXT_MUTED_CLASS)}>{t(operationsKey('common.loadingEditor'))}</div>}>
              <Editor
                height="100%"
                defaultLanguage="json"
                value={page.detailJsonPreview}
                theme={monacoTheme}
                options={{
                  readOnly: true,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  wordWrap: 'on',
                  lineNumbers: 'on',
                  folding: true,
                  fontSize: 12,
                  tabSize: 2,
                }}
              />
            </Suspense>
          </div>
        </>
      ) : (
        <QueryErrorPanel message={t(operationsKey('logs.detailLoadFailed'))} onRetry={page.retryLogDetail} />
      )}
    </CreateEditModalShell>
  );
};
