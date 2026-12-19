import React, { useCallback, useEffect, useState } from 'react';
import { AppButton } from '../../shared/ui/AppButton';

type FreezeReport = { route: string; durationMs: number; name: string; at: string };
type ServerErrorReport = { status: number; path: string; message: string; at: string };

type DiagnosticsBody = {
  success?: boolean;
  freezes?: FreezeReport[];
  serverErrors?: ServerErrorReport[];
};

export const ClientDiagnosticsPage: React.FC = () => {
  const [body, setBody] = useState<DiagnosticsBody | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    void fetch('/api/client-diagnostics', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<DiagnosticsBody>;
      })
      .then(setBody)
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Could not load diagnostics.');
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const freezes = body?.freezes ?? [];
  const serverErrors = body?.serverErrors ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4 text-start">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-slate-900">Client diagnostics</h1>
        <AppButton type="button" intent="secondary" size="sm" onClick={load}>Refresh</AppButton>
      </div>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-800">Freezes over 2 seconds</h2>
        {freezes.length === 0 ? <p className="text-sm text-slate-600">No freezes recorded.</p> : (
          <ul className="space-y-1 text-sm text-slate-800">
            {freezes.map((row) => (
              <li key={`${row.at}-${row.route}`}>{`${row.at} ${row.durationMs}ms ${row.route} ${row.name}`}</li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-800">Server 5xx errors</h2>
        {serverErrors.length === 0 ? <p className="text-sm text-slate-600">No server errors recorded.</p> : (
          <ul className="space-y-1 text-sm text-slate-800">
            {serverErrors.map((row) => (
              <li key={`${row.at}-${row.path}`}>{`${row.at} ${row.status} ${row.path} ${row.message}`}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
