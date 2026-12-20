import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import {
  AppTableGrid,
  ListPageShell,
  ListPageToolbarFrame,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  QueryErrorPanel,
  ToolbarActionGroupWithRefresh,
} from '../../shared/ui';
import {
  createClientDiagnosticsGridColumns,
  toClientDiagnosticsRows,
  type ClientDiagnosticsBody,
} from './clientDiagnosticsGridColumns';

export const ClientDiagnosticsPage: React.FC = () => {
  const t = useCultureT();
  const [body, setBody] = useState<ClientDiagnosticsBody | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(() => {
    setError('');
    setIsLoading(true);
    void fetch('/api/client-diagnostics', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<ClientDiagnosticsBody>;
      })
      .then(setBody)
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => toClientDiagnosticsRows(body), [body]);
  const columns = useMemo(() => createClientDiagnosticsGridColumns(t), [t]);

  return (
    <ListPageShell>
      <ListPageToolbarFrame>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh onRefresh={load} isRefreshing={isLoading} actions={[]} />
        </div>
      </ListPageToolbarFrame>
      <AppTableGrid
        presentation="auto"
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.key}
        isLoading={isLoading && !body}
        loadingMessage={t('clientDiagnostics.list.loading')}
        errorContent={error ? (
          <QueryErrorPanel
            message={t('clientDiagnostics.list.loadError')}
            detail={error}
            onRetry={load}
            isRetrying={isLoading}
          />
        ) : undefined}
        isEmpty={!isLoading && !error && rows.length === 0}
        emptyMessage={t('clientDiagnostics.list.empty')}
      />
    </ListPageShell>
  );
};
