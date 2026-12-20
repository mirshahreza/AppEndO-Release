import React from 'react';
import { BookOpen, Braces, FileText, RefreshCw } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { AppSplitButton, showAppFeedbackToast, SplitButtonMenuItem } from '../../../shared/ui';
import {
  buildServerFunctionDocsRefreshUrl,
  buildServerFunctionOpenApiUrl,
  buildServerFunctionSwaggerUrl,
  openServerFunctionDocUrl,
  type ServerFunctionDocsScope,
} from '../../../shared/server-functions/serverFunctionDocsUrls';

/** Open Swagger UI / OpenAPI JSON and refresh their caches; shared by the split button and list toolbars. */
export function useServerFunctionDocsActions(scope: ServerFunctionDocsScope, functionId: string | null = null) {
  const t = useCultureT();
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const isUnavailable = scope === 'function' && !functionId;

  const openSwagger = React.useCallback(() => {
    if (!isUnavailable) {
      openServerFunctionDocUrl(buildServerFunctionSwaggerUrl(scope, functionId));
    }
  }, [functionId, isUnavailable, scope]);

  const openOpenApi = React.useCallback(() => {
    if (!isUnavailable) {
      openServerFunctionDocUrl(buildServerFunctionOpenApiUrl(scope, functionId));
    }
  }, [functionId, isUnavailable, scope]);

  const refreshDocs = React.useCallback(async (): Promise<boolean> => {
    if (isUnavailable || isRefreshing) {
      return false;
    }
    setIsRefreshing(true);
    try {
      const response = await fetch(buildServerFunctionDocsRefreshUrl(scope, functionId), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error('Refresh failed');
      }
      showAppFeedbackToast(t('serverFunctions.list.docs.refreshed'), { type: 'success' });
      return true;
    } catch {
      showAppFeedbackToast(t('serverFunctions.list.docs.refreshFailed'), { type: 'error' });
      return false;
    } finally {
      setIsRefreshing(false);
    }
  }, [functionId, isRefreshing, isUnavailable, scope, t]);

  return { openSwagger, openOpenApi, refreshDocs, isRefreshing, isUnavailable };
}

type ServerFunctionDocsToolbarButtonsProps = {
  scope: ServerFunctionDocsScope;
  functionId?: string | null;
  disabled?: boolean;
};

export const ServerFunctionDocsToolbarButtons: React.FC<ServerFunctionDocsToolbarButtonsProps> = ({
  scope,
  functionId = null,
  disabled = false,
}) => {
  const t = useCultureT();
  const [isOpen, setIsOpen] = React.useState(false);
  const docs = useServerFunctionDocsActions(scope, functionId);
  const { isRefreshing } = docs;
  const isFunctionScope = scope === 'function';
  const isDisabled = disabled || docs.isUnavailable;

  const openSwagger = () => {
    docs.openSwagger();
    setIsOpen(false);
  };

  const openOpenApi = () => {
    docs.openOpenApi();
    setIsOpen(false);
  };

  const refreshDocs = async () => {
    if (await docs.refreshDocs()) {
      setIsOpen(false);
    }
  };

  const triggerLabel = isFunctionScope ? t('serverFunctions.list.docs.route') : t('serverFunctions.list.docs.api');

  return (
    <AppSplitButton
      intent="utility"
      size="sm"
      icon={<FileText className="h-3.5 w-3.5" />}
      label={isFunctionScope ? <span className="hidden lg:inline">{triggerLabel}</span> : triggerLabel}
      disabled={isDisabled}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      triggerAriaLabel={triggerLabel}
      menuAriaLabel={`${triggerLabel} formats`}
      title={triggerLabel}
      menuClassName="min-w-[11.5rem]"
    >
      <SplitButtonMenuItem
        icon={<BookOpen className="h-3.5 w-3.5 shrink-0 text-cyan-600" />}
        onClick={openSwagger}
      >
        Swagger UI
      </SplitButtonMenuItem>
      <SplitButtonMenuItem
        icon={<Braces className="h-3.5 w-3.5 shrink-0 text-cyan-600" />}
        onClick={openOpenApi}
      >
        OpenAPI JSON
      </SplitButtonMenuItem>
      <div className="my-1 border-t border-slate-100" aria-hidden="true" />
      <SplitButtonMenuItem
        icon={(
          <RefreshCw
            className={`h-3.5 w-3.5 shrink-0 text-cyan-600 ${isRefreshing ? 'animate-spin' : ''}`}
          />
        )}
        disabled={isRefreshing}
        onClick={() => {
          void refreshDocs();
        }}
      >
        {isRefreshing ? t('serverFunctions.list.docs.refreshing') : t('serverFunctions.list.docs.refresh')}
      </SplitButtonMenuItem>
    </AppSplitButton>
  );
};
