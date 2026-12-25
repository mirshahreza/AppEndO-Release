import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AppButton, QueryErrorPanel, UiChip, UiInput, UiSelect } from '../../../../shared/ui';
import { formatQueryError } from '../../../../shared/api/client';
import {
  API_CATALOG_CONNECTION_ENVIRONMENTS,
  API_CATALOG_OAUTH_MESSAGE_TYPE,
  type ApiCatalogConnectionEnvironment,
  type ApiCatalogOAuthMessage,
  type ApiCatalogUserConnectionDto,
  type ApiCatalogUserConnectionFamilyDto,
} from '../../../../shared/api/contracts/api-catalog/types';
import {
  pollApiCatalogOAuthSession,
  startApiCatalogOAuthFlow,
  useApiCatalogUserConnectionsQuery,
  useApiCatalogUserFamiliesQuery,
  useConnectApiCatalogApiKeyMutation,
  useDisconnectApiCatalogConnectionMutation,
} from '../../../../shared/api/queries/apiCatalogUserConnections';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { SETTINGS_CONTROL_CLASS, SettingsField, SettingsFormGroup } from '../form/SettingsFormPrimitives';

/** #321 phase 5 — Settings → My API connections (07.7). */

const K = 'settings.forms.apiMyConnections';
const OAUTH_POLL_INTERVAL_MS = 1500;
const OAUTH_POLL_TIMEOUT_MS = 5 * 60 * 1000;

const STATUS_COLOR = { connected: 'success', expired: 'warning', disconnected: 'default' } as const;

const ConnectionRow: React.FC<{
  connection: ApiCatalogUserConnectionDto;
  familyLabel: string;
}> = ({ connection, familyLabel }) => {
  const t = useSettingsFormT();
  const disconnect = useDisconnectApiCatalogConnectionMutation();
  return (
    <li
      className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3"
      data-testid={`api-my-connection-${connection.id}`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{familyLabel}</p>
        <p className="text-xs text-slate-500">
          {t(`${K}.environment.${connection.environment}`)}
          {connection.label ? ` · ${connection.label}` : ''}
        </p>
      </div>
      <UiChip color={STATUS_COLOR[connection.status] ?? 'default'} size="sm" variant="soft">
        {t(`${K}.status.${connection.status}`)}
      </UiChip>
      <AppButton
        size="sm"
        intent="secondary"
        isDisabled={disconnect.isPending}
        onClick={() => disconnect.mutate(connection.id)}
      >
        {t(`${K}.disconnect`)}
      </AppButton>
    </li>
  );
};

const ApiKeyConnectRow: React.FC<{
  family: ApiCatalogUserConnectionFamilyDto;
  environmentOptions: readonly ApiCatalogConnectionEnvironment[];
}> = ({ family, environmentOptions }) => {
  const t = useSettingsFormT();
  const connect = useConnectApiCatalogApiKeyMutation();
  const [environment, setEnvironment] = useState<ApiCatalogConnectionEnvironment>(environmentOptions[0] ?? 'sandbox');
  const [apiKey, setApiKey] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onConnect = () => {
    setError(null);
    connect.mutate(
      {
        familyId: family.id,
        environment,
        apiKey: apiKey.trim(),
        label: label.trim() || null,
      },
      { onError: (err) => setError(formatQueryError(err, t(`${K}.connectError`))) },
    );
  };

  return (
    <li className="flex flex-col gap-3 border-t border-slate-100 py-4 first:border-t-0" data-testid={`api-my-family-${family.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-800">{t(family.titleKey)}</p>
        <UiChip color="default" size="sm" variant="soft">{t(`${K}.authKind.api_key`)}</UiChip>
      </div>
      <div className="flex flex-col gap-3 sm:max-w-lg">
        <SettingsField label={t(`${K}.environment.label`)} labelBand={false}>
          <UiSelect
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={environment}
            onChange={(event) => setEnvironment(event.target.value as ApiCatalogConnectionEnvironment)}
          >
            {environmentOptions.map((env) => (
              <option key={env} value={env}>{t(`${K}.environment.${env}`)}</option>
            ))}
          </UiSelect>
        </SettingsField>
        <SettingsField label={t(`${K}.apiKey.label`)} labelBand={false}>
          <UiInput
            type="password"
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
          />
        </SettingsField>
        <SettingsField label={t(`${K}.label.optional`)} labelBand={false}>
          <UiInput
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </SettingsField>
        {error ? <p className="text-sm text-rose-600" role="alert">{error}</p> : null}
        <AppButton
          size="sm"
          intent="primary"
          isDisabled={!apiKey.trim() || connect.isPending}
          onClick={onConnect}
        >
          {t(`${K}.connect`)}
        </AppButton>
      </div>
    </li>
  );
};

const OAuthConnectRow: React.FC<{
  family: ApiCatalogUserConnectionFamilyDto;
  environmentOptions: readonly ApiCatalogConnectionEnvironment[];
  onComplete: () => void;
}> = ({ family, environmentOptions, onComplete }) => {
  const t = useSettingsFormT();
  const [environment, setEnvironment] = useState<ApiCatalogConnectionEnvironment>(environmentOptions[0] ?? 'sandbox');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sessionRef = useRef<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const clearPoll = useCallback(() => {
    if (pollRef.current != null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    sessionRef.current = null;
    setPending(false);
  }, []);

  useEffect(() => () => clearPoll(), [clearPoll]);

  const finishOAuth = useCallback((message: ApiCatalogOAuthMessage) => {
    if (message.status !== 'complete') {
      // `message.error` is a fixed code, not text for people.
      setError(t(`${K}.oauth.error`));
      clearPoll();
      return;
    }
    setError(null);
    clearPoll();
    onComplete();
  }, [clearPoll, onComplete, t]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as Partial<ApiCatalogOAuthMessage>;
      if (payload?.type !== API_CATALOG_OAUTH_MESSAGE_TYPE) return;
      if (sessionRef.current && payload.sessionId !== sessionRef.current) return;
      finishOAuth(payload as ApiCatalogOAuthMessage);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [finishOAuth]);

  const startPoll = useCallback((sessionId: string) => {
    const startedAt = Date.now();
    pollRef.current = window.setInterval(() => {
      void (async () => {
        if (Date.now() - startedAt > OAUTH_POLL_TIMEOUT_MS) {
          setError(t(`${K}.oauth.timeout`));
          clearPoll();
          return;
        }
        try {
          const session = await pollApiCatalogOAuthSession(sessionId);
          if (session.status === 'pending') return;
          finishOAuth({
            type: API_CATALOG_OAUTH_MESSAGE_TYPE,
            sessionId,
            ...session,
          });
        } catch (err) {
          setError(formatQueryError(err, t(`${K}.oauth.error`)));
          clearPoll();
        }
      })();
    }, OAUTH_POLL_INTERVAL_MS);
  }, [clearPoll, finishOAuth, t]);

  const onConnect = async () => {
    setError(null);
    setPending(true);
    try {
      const { authorizeUrl, sessionId } = await startApiCatalogOAuthFlow(family.id, environment);
      sessionRef.current = sessionId;
      window.open(authorizeUrl, 'appendo-api-catalog-oauth', 'noopener,noreferrer,width=520,height=720');
      startPoll(sessionId);
    } catch (err) {
      setError(formatQueryError(err, t(`${K}.connectError`)));
      setPending(false);
    }
  };

  return (
    <li className="flex flex-col gap-3 border-t border-slate-100 py-4 first:border-t-0" data-testid={`api-my-family-${family.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-800">{t(family.titleKey)}</p>
        <UiChip color="accent" size="sm" variant="soft">{t(`${K}.authKind.oauth2_auth_code`)}</UiChip>
      </div>
      <div className="flex flex-col gap-3 sm:max-w-lg">
        <SettingsField label={t(`${K}.environment.label`)} labelBand={false}>
          <UiSelect
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={environment}
            onChange={(event) => setEnvironment(event.target.value as ApiCatalogConnectionEnvironment)}
          >
            {environmentOptions.map((env) => (
              <option key={env} value={env}>{t(`${K}.environment.${env}`)}</option>
            ))}
          </UiSelect>
        </SettingsField>
        {error ? <p className="text-sm text-rose-600" role="alert">{error}</p> : null}
        <AppButton size="sm" intent="primary" isDisabled={pending} onClick={() => { void onConnect(); }}>
          {pending ? t(`${K}.oauth.pending`) : t(`${K}.oauth.connect`)}
        </AppButton>
      </div>
    </li>
  );
};

export const MyApiConnectionsSection: React.FC = () => {
  const t = useSettingsFormT();
  const queryClient = useQueryClient();
  const familiesQuery = useApiCatalogUserFamiliesQuery();
  const connectionsQuery = useApiCatalogUserConnectionsQuery();

  const familyById = useMemo(() => {
    const map = new Map<string, ApiCatalogUserConnectionFamilyDto>();
    for (const family of familiesQuery.data ?? []) map.set(family.id, family);
    return map;
  }, [familiesQuery.data]);

  const connectionsByFamily = useMemo(() => {
    const map = new Map<string, ApiCatalogUserConnectionDto[]>();
    for (const connection of connectionsQuery.data ?? []) {
      if (!connection.familyId) continue;
      const list = map.get(connection.familyId) ?? [];
      list.push(connection);
      map.set(connection.familyId, list);
    }
    return map;
  }, [connectionsQuery.data]);

  const environmentsStillAvailable = useCallback((familyId: string) => {
    const existing = connectionsByFamily.get(familyId) ?? [];
    return API_CATALOG_CONNECTION_ENVIRONMENTS.filter(
      (env) => !existing.some((connection) => connection.environment === env),
    );
  }, [connectionsByFamily]);

  const availableFamilies = useMemo(
    () => (familiesQuery.data ?? []).filter((family) => environmentsStillAvailable(family.id).length > 0),
    [environmentsStillAvailable, familiesQuery.data],
  );

  const refreshConnections = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['settings', 'api-my-connections', 'connections'] });
  }, [queryClient]);

  if (familiesQuery.isError || connectionsQuery.isError) {
    return (
      <QueryErrorPanel
        message={t(`${K}.loadError`)}
        onRetry={() => {
          void familiesQuery.refetch();
          void connectionsQuery.refetch();
        }}
      />
    );
  }

  if (familiesQuery.isLoading || connectionsQuery.isLoading) {
    return <p className="text-sm text-slate-500">{t(`${K}.loading`)}</p>;
  }

  return (
    <div className="flex flex-col gap-8" data-testid="api-my-connections-settings">
      <SettingsFormGroup sectionId="api-my-connections" title={t(`${K}.connected.title`)} description={t(`${K}.connected.description`)} divided>
        {(connectionsQuery.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">{t(`${K}.connected.empty`)}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(connectionsQuery.data ?? []).map((connection) => {
              const family = connection.familyId ? familyById.get(connection.familyId) : undefined;
              const familyLabel = family ? t(family.titleKey) : (connection.familyId ?? connection.catalogId);
              return (
                <ConnectionRow key={connection.id} connection={connection} familyLabel={familyLabel} />
              );
            })}
          </ul>
        )}
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="api-my-connections" title={t(`${K}.available.title`)} description={t(`${K}.available.description`)} divided>
        {availableFamilies.length === 0 ? (
          <p className="text-sm text-slate-500">{t(`${K}.available.empty`)}</p>
        ) : (
          <ul>
            {availableFamilies.map((family) => {
              const environmentOptions = environmentsStillAvailable(family.id);
              return family.authKind === 'oauth2_auth_code'
                ? (
                  <OAuthConnectRow
                    key={family.id}
                    family={family}
                    environmentOptions={environmentOptions}
                    onComplete={refreshConnections}
                  />
                )
                : (
                  <ApiKeyConnectRow
                    key={family.id}
                    family={family}
                    environmentOptions={environmentOptions}
                  />
                );
            })}
          </ul>
        )}
      </SettingsFormGroup>
    </div>
  );
};

export default MyApiConnectionsSection;