import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Loader2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { AppButton, CreateEditModalShell, UiProgress } from '../../../shared/ui';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';
import type { SyncModelsModel } from '../hooks/useSyncModels';
import type { SyncModelItem, SyncModelItemStatus } from '../types/syncModels';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';

type SyncModelsDialogProps = {
  syncModels: SyncModelsModel;
  dataSourceName: string | null;
};

export const SyncModelsDialog: React.FC<SyncModelsDialogProps> = ({
  syncModels,
  dataSourceName,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const {
    state,
    completedCount,
    progressPercent,
    totalCount,
    staleCount,
    errorCount,
    createdCount,
    refreshedCount,
  } = syncModels;

  if (!state.open) {
    return null;
  }

  const canDismiss = state.finished && !state.isRunning;
  const currentItem = state.items.find((item) => item.status === 'running');
  const title = t('dataStudio.sync.title');
  const progressText = interpolateOperationsTemplate(
    t(state.isRunning ? 'dataStudio.sync.progressRunning' : 'dataStudio.sync.progressDone'),
    {
      current: Math.min(completedCount + (state.isRunning ? 1 : 0), totalCount).toLocaleString(locale),
      total: totalCount.toLocaleString(locale),
    },
  );
  const countText = (key: string, count: number) => (
    interpolateOperationsTemplate(t(key), { count: count.toLocaleString(locale) })
  );

  return (
    <CreateEditModalShell
      size="maximized"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={RefreshCw} title={title} />}
      subtitle={dataSourceName
        ? interpolateOperationsTemplate(t('dataStudio.sync.connection'), { name: dataSourceName })
        : undefined}
      showCloseButton={canDismiss}
      closeOnEscape={canDismiss}
      onClose={canDismiss ? syncModels.closeSyncModels : ignoreClose}
      onBackdropClick={canDismiss ? syncModels.closeSyncModels : ignoreClose}
      shellClassName={`flex min-h-0 flex-col overflow-hidden ${CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}`}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0"
      footer={(
        <AppButton intent="cancel" size="sm" disabled={!canDismiss} onClick={syncModels.closeSyncModels}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="shrink-0 space-y-2">
          <UiProgress
            value={progressPercent}
            label={progressText}
            showOutput
            color={state.finished && errorCount > 0 ? 'warning' : 'accent'}
            size="sm"
          />
          {currentItem ? (
            <p className="text-xs text-indigo-700">
              <span className="font-semibold">
                {t(currentItem.action === 'create' ? 'dataStudio.sync.nowCreating' : 'dataStudio.sync.nowRefreshing')}
              </span>
              {' '}
              <bdi className="font-mono">{currentItem.objectName}</bdi>
            </p>
          ) : null}
          {state.finished ? (
            <div className="flex flex-col gap-1">
              <p className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs', TEXT_SECONDARY_CLASS)}>
                <span>{countText('dataStudio.sync.countCreated', createdCount)}</span>
                <span>{countText('dataStudio.sync.countRefreshed', refreshedCount)}</span>
                {staleCount > 0 ? (
                  <span className="text-amber-700">{countText('dataStudio.sync.countStale', staleCount)}</span>
                ) : null}
                {errorCount > 0 ? (
                  <span className="font-semibold text-rose-700">{countText('dataStudio.sync.countFailed', errorCount)}</span>
                ) : null}
              </p>
              {errorCount > 0 ? <DialogErrorText>{t('dataStudio.sync.failedHint')}</DialogErrorText> : null}
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {state.items.map((item) => (
              <li key={item.key}>
                <SyncModelItemCard item={item} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </CreateEditModalShell>
  );
};

const resolveCardStatusKey = (item: SyncModelItem): string => {
  const creates = item.action === 'create';
  switch (item.status) {
    case 'pending':
      return 'dataStudio.sync.statusPending';
    case 'running':
      return creates ? 'dataStudio.sync.statusCreating' : 'dataStudio.sync.statusRefreshing';
    case 'error':
      return 'dataStudio.sync.itemFailed';
    case 'stale':
      return 'dataStudio.sync.statusStale';
    default:
      return creates ? 'dataStudio.sync.statusCreated' : 'dataStudio.sync.statusRefreshed';
  }
};

const STATUS_TEXT_CLASS: Record<SyncModelItemStatus, string> = {
  done: TEXT_MUTED_CLASS,
  pending: TEXT_MUTED_CLASS,
  running: 'text-indigo-700',
  stale: 'text-amber-700',
  error: 'text-rose-700',
};

const SyncModelItemCard: React.FC<{ item: SyncModelItem }> = ({ item }) => {
  const t = useOptionalCultureT();
  const statusText = item.status === 'error' && item.message
    ? item.message
    : t(resolveCardStatusKey(item));

  return (
    <div className={cn('flex h-full items-start gap-2 rounded-lg border px-3 py-2.5 text-xs', BORDER_DEFAULT_CLASS)}>
      <StepStatusIcon status={item.status} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p
          className={cn(
            'break-words font-mono font-semibold leading-snug',
            item.status === 'pending' ? TEXT_MUTED_CLASS : TEXT_STRONG_CLASS,
          )}
        >
          <bdi dir="ltr">
            {item.objectName.split(/(?<=[_.])/).map((part, index) => (
              <React.Fragment key={index}>
                {index > 0 ? <wbr /> : null}
                {part}
              </React.Fragment>
            ))}
          </bdi>
        </p>
        <p className={cn('break-words leading-snug', STATUS_TEXT_CLASS[item.status])}>{statusText}</p>
      </div>
    </div>
  );
};

const StepStatusIcon: React.FC<{ status: SyncModelItemStatus }> = ({ status }) => {
  const className = 'mt-px h-4 w-4 shrink-0';
  if (status === 'done') {
    return <CheckCircle2 className={cn(className, 'text-emerald-600')} aria-hidden />;
  }
  if (status === 'stale') {
    return <AlertTriangle className={cn(className, 'text-amber-600')} aria-hidden />;
  }
  if (status === 'running') {
    return <Loader2 className={cn(className, 'animate-spin text-indigo-600')} aria-hidden />;
  }
  if (status === 'error') {
    return <XCircle className={cn(className, 'text-rose-600')} aria-hidden />;
  }
  return <Circle className={cn(className, TEXT_SUBTLE_CLASS)} aria-hidden />;
};
