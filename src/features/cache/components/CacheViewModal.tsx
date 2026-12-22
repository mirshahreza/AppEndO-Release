import React from 'react';
import { Key, Loader2, X } from 'lucide-react';
import { AppButton, CreateEditModalShell, QueryErrorPanel } from '../../../shared/ui';
import type { CacheEntryRecord } from '../../../shared/api/contracts/cache/types';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { formatCacheSize } from '../utils';
import { cn } from '../../../lib/utils';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';

type CacheViewModalProps = {
  item: CacheEntryRecord;
  viewValue: string | null;
  isViewLoading: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  onClose: () => void;
};

export const CacheViewModal: React.FC<CacheViewModalProps> = ({
  item,
  viewValue,
  isViewLoading,
  loadFailed,
  onRetry,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const fill = (key: string, values: Record<string, string>) => interpolateOperationsTemplate(t(key), values);

  return (
    <CreateEditModalShell
      size="maximized"
      shellClassName={CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
      ariaLabel={item.cacheKey}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <Key className="h-4 w-4 shrink-0 text-cyan-600" aria-hidden="true" />
          <bdi className="truncate font-mono" title={item.cacheKey}>{item.cacheKey}</bdi>
        </span>
      )}
      subtitle={(
        <div className={cn('flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs', TEXT_MUTED_CLASS)}>
          <span>{fill(operationsKey('cache.view.type'), { value: item.cacheType })}</span>
          <span>{fill(operationsKey('cache.view.size'), { value: `\u2066${formatCacheSize(item.sizeBytes)}\u2069` })}</span>
          <span>{fill(operationsKey('cache.view.hits'), { count: item.hitCount.toLocaleString(locale) })}</span>
          {!isViewLoading && viewValue != null ? (
            <span>
              {fill(operationsKey('cache.view.characters'), { count: viewValue.length.toLocaleString(locale) })}
            </span>
          ) : null}
        </div>
      )}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      {isViewLoading ? (
        <div className={cn('flex h-full items-center justify-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t(operationsKey('cache.loadingValue'))}
        </div>
      ) : loadFailed ? (
        <QueryErrorPanel message={t(operationsKey('cache.loadValueFailed'))} onRetry={onRetry} />
      ) : (
        <pre
          dir="ltr"
          className={cn('m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed', TEXT_DEFAULT_CLASS)}
        >
          {viewValue}
        </pre>
      )}
    </CreateEditModalShell>
  );
};
