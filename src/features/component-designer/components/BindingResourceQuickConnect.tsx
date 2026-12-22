import * as React from 'react';
import { Cable, Link2, Loader2, Plus, RefreshCw } from 'lucide-react';
import type { DataSourceDefinition, DesignerApiOperationMethod, DesignerBindingDefinitions } from '../../../domain/component-designer/types';
import { isDefaultGridTemplateFieldList } from '../../../domain/component-designer/designerDataGridColumns';
import {
  buildDataSourceFromEndpoint,
  inferResourceIdFromEndpoint,
  inferResourceNameFromEndpoint,
} from '../../../domain/component-designer/bindingResourceModel';
import { buildDataSourceFromConnector } from '../../../domain/component-designer/dataConnectorBinding';
import type { WorkspaceDataConnectorSummary } from '../../../domain/component-designer/dataConnectorTypes';
import { getDataSources } from '../../../domain/component-designer/bindingRegistry';
import { fetchEndpointFormFields, fetchEndpointResponseFields } from '../../../shared/api/queries/api-endpoint-schema';
import { fetchDesignerDataConnectors } from '../../../shared/api/queries/component-designer-connectors';
import { useAccessibleApiRoutesQuery } from '../../../shared/api/queries/my-apis';
import { AppButton } from '../../../shared/ui/AppButton';
import { FormField, FormSection, UiInput, UiSelect } from '../../../shared/ui';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { BindingApiEndpointPicker } from './BindingApiEndpointPicker';
import {
  fillWizardTemplate,
  useWizardText,
  WizardCode,
  WizardFacts,
  WizardLoading,
  WizardNotice,
} from './bindingWizardParts';

type BindingResourceQuickConnectProps = {
  bindingDefinitions: DesignerBindingDefinitions;
  dataSourceId: string;
  quickEndpoint: string;
  onDataSourceIdChange: (value: string) => void;
  onQuickEndpointChange: (value: string) => void;
  onCreateResource?: (dataSource: DataSourceDefinition) => void;
  suggestedFields?: string[];
  /** Default HTTP method shown in the picker (e.g. grids load via GET). */
  defaultMethod?: DesignerApiOperationMethod;
  /** Restricts the route list to specific methods. */
  methodFilter?: readonly DesignerApiOperationMethod[];
  /** Whether Connect reads request fields (forms) or response row fields (grids). */
  fieldSource?: 'request' | 'response';
  /** Reports the running schema request, so the wizard can block close and step changes. */
  onBusyChange?: (busy: boolean) => void;
};

/** `error`: nothing was connected. `warning`: connected, but with older field names. */
type ConnectMessage = { tone: 'error' | 'warning'; text: string };

type ConnectSourceMode = 'internal-api' | 'workspace-connector';

export const BindingResourceQuickConnect: React.FC<BindingResourceQuickConnectProps> = ({
  bindingDefinitions,
  dataSourceId,
  quickEndpoint,
  onDataSourceIdChange,
  onQuickEndpointChange,
  onCreateResource,
  suggestedFields = [],
  defaultMethod = 'GET',
  methodFilter,
  fieldSource = 'request',
  onBusyChange,
}) => {
  const { t } = useWizardText();
  const dataSourceOptions = React.useMemo(
    () => Object.values(getDataSources(bindingDefinitions)),
    [bindingDefinitions],
  );

  const [quickMethod, setQuickMethod] = React.useState<DesignerApiOperationMethod>(defaultMethod);
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [connectMessage, setConnectMessage] = React.useState<ConnectMessage | null>(null);
  const [sourceMode, setSourceMode] = React.useState<ConnectSourceMode>('internal-api');
  const [connectors, setConnectors] = React.useState<WorkspaceDataConnectorSummary[]>([]);
  const [connectorsLoading, setConnectorsLoading] = React.useState(false);
  const [connectorsError, setConnectorsError] = React.useState<unknown>(null);
  const [connectorsAttempt, setConnectorsAttempt] = React.useState(0);
  const [selectedConnectorId, setSelectedConnectorId] = React.useState('');
  const [connectorPath, setConnectorPath] = React.useState('');
  const routesQuery = useAccessibleApiRoutesQuery();

  React.useEffect(() => {
    setQuickMethod(defaultMethod);
    setConnectMessage(null);
    setIsConnecting(false);
  }, [defaultMethod]);

  React.useEffect(() => {
    if (sourceMode !== 'workspace-connector') {
      return;
    }
    let cancelled = false;
    setConnectorsLoading(true);
    setConnectorsError(null);
    void fetchDesignerDataConnectors()
      .then((items) => {
        if (!cancelled) {
          setConnectors(items);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setConnectorsError(error ?? new Error());
        }
      })
      .finally(() => {
        if (!cancelled) {
          setConnectorsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [connectorsAttempt, sourceMode]);

  const normalizedQuickPath = quickEndpoint.trim().replace(/\/+$/, '').toLowerCase();
  const matchedRoute = React.useMemo(() => {
    const routes = routesQuery.data ?? [];
    if (!normalizedQuickPath) {
      return undefined;
    }
    const matches = routes.filter((route) => route.path.trim().replace(/\/+$/, '').toLowerCase() === normalizedQuickPath);
    return matches.find((route) => route.method.toUpperCase() === quickMethod) ?? matches[0];
  }, [normalizedQuickPath, quickMethod, routesQuery.data]);

  const selectedDataSource = dataSourceId ? bindingDefinitions.dataSources[dataSourceId] : undefined;
  const inferredId = inferResourceIdFromEndpoint(quickEndpoint);
  const inferredName = inferResourceNameFromEndpoint(quickEndpoint);
  const canQuickConnect = quickEndpoint.trim().length > 0 && inferredId.length > 0;
  const selectedConnector = connectors.find((item) => item.id === selectedConnectorId);
  const canConnectorConnect = Boolean(selectedConnector && onCreateResource);

  const handleQuickConnect = async () => {
    if (!canQuickConnect || !onCreateResource || isConnecting) {
      return;
    }

    setIsConnecting(true);
    onBusyChange?.(true);
    setConnectMessage(null);

    try {
      const existing = inferredId ? bindingDefinitions.dataSources[inferredId] : undefined;
      const existingFields = existing?.fields ?? [];
      const hasUsableExistingFields = existingFields.length > 0
        && !(fieldSource === 'response' && isDefaultGridTemplateFieldList(existingFields));

      let resolvedFields: string[] = [];
      let schemaLookupFailed = false;

      if (matchedRoute?.id) {
        try {
          if (fieldSource === 'response') {
            const responseFields = await fetchEndpointResponseFields(
              matchedRoute.id,
              quickMethod,
              { endpointPath: quickEndpoint.trim(), refreshOpenApi: true },
            );
            if (responseFields.length > 0) {
              resolvedFields = responseFields;
            }
          } else {
            const apiFields = await fetchEndpointFormFields(
              matchedRoute.id,
              quickMethod,
              { endpointPath: quickEndpoint.trim(), refreshOpenApi: true },
            );
            const names = apiFields.map((field) => field.name).filter(Boolean);
            if (names.length > 0) {
              resolvedFields = names;
            }
          }
        } catch {
          schemaLookupFailed = true;
        }
      }

      if (resolvedFields.length === 0) {
        if (hasUsableExistingFields) {
          resolvedFields = existingFields;
        } else if (fieldSource === 'response') {
          resolvedFields = isDefaultGridTemplateFieldList(suggestedFields) ? [] : suggestedFields;
        } else {
          resolvedFields = suggestedFields;
        }
      }

      if (schemaLookupFailed && resolvedFields.length === 0) {
        setConnectMessage({
          tone: 'error',
          text: t(fieldSource === 'response'
            ? 'designer.binding.connect.schemaFailedColumns'
            : 'designer.binding.connect.schemaFailedFields'),
        });
        return;
      }

      if (schemaLookupFailed && resolvedFields.length > 0) {
        setConnectMessage({ tone: 'warning', text: t('designer.binding.connect.schemaStale') });
      }

      const built = buildDataSourceFromEndpoint(quickEndpoint, {
        existingId: inferredId,
        fields: resolvedFields,
        primaryKey: existing?.primaryKey,
        method: quickMethod,
      });
      const dataSource = existing
        ? {
          ...existing,
          endpoint: built.endpoint,
          operations: built.operations,
          fields: resolvedFields.length > 0 ? resolvedFields : existing.fields,
          connectorType: 'internal-api' as const,
          connectorRef: undefined,
        }
        : { ...built, connectorType: 'internal-api' as const };

      onCreateResource(dataSource);
      onDataSourceIdChange(dataSource.id);
    } finally {
      setIsConnecting(false);
      onBusyChange?.(false);
    }
  };

  const handleConnectorConnect = () => {
    if (!selectedConnector || !onCreateResource) {
      return;
    }
    setConnectMessage(null);
    const dataSource = buildDataSourceFromConnector(selectedConnector, {
      fields: suggestedFields,
      path: selectedConnector.connectorType === 'rest-external' ? connectorPath.trim() || undefined : undefined,
      staticFilePath: selectedConnector.connectorType === 'static-file'
        ? selectedConnector.staticFilePath
        : undefined,
      staticFileFormat: selectedConnector.connectorType === 'static-file'
        ? selectedConnector.staticFileFormat
        : undefined,
      graphqlQuery: selectedConnector.connectorType === 'graphql'
        ? selectedConnector.graphqlQuery
        : undefined,
    });
    onCreateResource(dataSource);
    onDataSourceIdChange(dataSource.id);
  };

  const fieldList = (fields: readonly string[]) => <WizardCode>{fields.join(', ')}</WizardCode>;

  return (
    <div className="flex flex-col gap-3">
      <FormField label={t('designer.binding.connect.sourceType')}>
        <UiSelect
          size="sm"
          value={sourceMode}
          disabled={isConnecting}
          onChange={(event) => {
            setSourceMode(event.target.value as ConnectSourceMode);
            setConnectMessage(null);
          }}
          ariaLabel={t('designer.binding.connect.sourceType')}
        >
          <option value="internal-api">{t('designer.binding.connect.sourceInternal')}</option>
          <option value="workspace-connector">{t('designer.binding.connect.sourceConnector')}</option>
        </UiSelect>
      </FormField>

      {sourceMode === 'internal-api' ? (
        <>
          {routesQuery.isLoading ? (
            <WizardLoading>{t('designer.binding.connect.routesLoading')}</WizardLoading>
          ) : null}

          {routesQuery.isError ? (
            <WizardNotice
              tone="error"
              action={(
                <AppButton intent="secondary" size="sm" onClick={() => { void routesQuery.refetch(); }}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                  {t('errors.retry')}
                </AppButton>
              )}
            >
              {t('designer.binding.connect.routesFailed')}
            </WizardNotice>
          ) : null}

          <FormField
            label={t('designer.binding.picker.path')}
            hint={t(fieldSource === 'response'
              ? 'designer.binding.connect.pathHintColumns'
              : 'designer.binding.connect.pathHintFields')}
          >
            <BindingApiEndpointPicker
              value={quickEndpoint}
              method={quickMethod}
              methodFilter={methodFilter}
              onChange={onQuickEndpointChange}
              onMethodChange={setQuickMethod}
            />
          </FormField>
          {canQuickConnect ? (
            <p className={`ps-[4px] text-xs ${TEXT_MUTED_CLASS}`}>
              {fillWizardTemplate(t('designer.binding.connect.willUse'), {
                name: <bdi className="font-semibold">{inferredName}</bdi>,
                request: <WizardCode>{quickMethod} {quickEndpoint.trim()}</WizardCode>,
              })}
            </p>
          ) : null}
          {connectMessage ? (
            <WizardNotice tone={connectMessage.tone}>{connectMessage.text}</WizardNotice>
          ) : null}
          <AppButton
            type="button"
            intent="secondary"
            size="sm"
            className="self-start"
            disabled={!canQuickConnect || !onCreateResource || isConnecting}
            aria-busy={isConnecting || undefined}
            onClick={() => { void handleQuickConnect(); }}
          >
            {isConnecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Link2 className="h-3.5 w-3.5" aria-hidden />
            )}
            {t(isConnecting ? 'designer.binding.connect.connecting' : 'designer.binding.connect.connect')}
          </AppButton>
        </>
      ) : (
        <>
          {connectorsLoading ? (
            <WizardLoading>{t('designer.binding.connect.connectorsLoading')}</WizardLoading>
          ) : null}
          {connectorsError ? (
            <WizardNotice
              tone="error"
              action={(
                <AppButton intent="secondary" size="sm" onClick={() => setConnectorsAttempt((value) => value + 1)}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                  {t('errors.retry')}
                </AppButton>
              )}
            >
              {formatDeleteErrorMessage(connectorsError, t, 'designer.binding.connect.connectorsFailed')}
            </WizardNotice>
          ) : null}
          {!connectorsLoading && !connectorsError && connectors.length === 0 ? (
            <WizardNotice tone="info">{t('designer.binding.connect.connectorsEmpty')}</WizardNotice>
          ) : null}
          <FormField
            label={t('designer.binding.connect.connector')}
            hint={t('designer.binding.connect.connectorHint')}
          >
            <UiSelect
              size="sm"
              value={selectedConnectorId}
              disabled={connectorsLoading || connectors.length === 0}
              onChange={(event) => setSelectedConnectorId(event.target.value)}
              ariaLabel={t('designer.binding.connect.connector')}
            >
              <option value="">{t('designer.binding.connect.selectConnector')}</option>
              {connectors.map((connector) => (
                <option key={connector.id} value={connector.id}>
                  {connector.name} ({connector.connectorType})
                </option>
              ))}
            </UiSelect>
          </FormField>
          {selectedConnector?.connectorType === 'rest-external' ? (
            <FormField label={t('designer.binding.connect.pathOverride')}>
              <UiInput
                size="sm"
                value={connectorPath}
                onChange={(event) => setConnectorPath(event.target.value)}
                placeholder={selectedConnector.defaultPath || '/v1/resource'}
                ariaLabel={t('designer.binding.connect.pathOverride')}
                autoDir={false}
                dir="ltr"
              />
            </FormField>
          ) : null}
          <AppButton
            type="button"
            intent="secondary"
            size="sm"
            className="self-start"
            disabled={!canConnectorConnect}
            onClick={handleConnectorConnect}
          >
            <Cable className="h-3.5 w-3.5" aria-hidden />
            {t('designer.binding.connect.connectConnector')}
          </AppButton>
        </>
      )}

      <FormField
        label={t('designer.binding.connect.existing')}
        hint={t('designer.binding.connect.existingHint')}
      >
        <div className="flex items-center gap-2">
          <UiSelect
            size="sm"
            className="min-w-0 flex-1"
            value={dataSourceId}
            disabled={isConnecting}
            onChange={(event) => onDataSourceIdChange(event.target.value)}
            ariaLabel={t('designer.binding.connect.existing')}
          >
            <option value="">{t('designer.binding.connect.selectResource')}</option>
            {dataSourceOptions.map((dataSource) => (
              <option key={dataSource.id} value={dataSource.id}>
                {dataSource.name} ({dataSource.id})
                {dataSource.connectorType && dataSource.connectorType !== 'internal-api'
                  ? ` · ${dataSource.connectorType}`
                  : ''}
              </option>
            ))}
          </UiSelect>
          {onCreateResource ? (
            <AppButton
              type="button"
              intent="secondary"
              size="sm"
              className="shrink-0"
              disabled={isConnecting}
              onClick={() => {
                const newId = `resource_${Date.now().toString(36)}`;
                onCreateResource({
                  id: newId,
                  name: t('designer.binding.connect.newResourceName'),
                  endpoint: '/api/',
                  fields: suggestedFields,
                  primaryKey: 'id',
                  connectorType: 'internal-api',
                });
                onDataSourceIdChange(newId);
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('designer.binding.connect.newResource')}
            </AppButton>
          ) : null}
        </div>
      </FormField>

      {selectedDataSource ? (
        <FormSection title={t('designer.binding.connect.selected')} divided>
          <WizardFacts
            facts={[
              {
                label: t('designer.binding.connect.endpoint'),
                value: selectedDataSource.endpoint
                  ? <WizardCode>{selectedDataSource.endpoint}</WizardCode>
                  : t('designer.binding.connect.notSet'),
              },
              {
                label: t('designer.binding.connect.connector'),
                value: (
                  <WizardCode>
                    {selectedDataSource.connectorType ?? 'internal-api'}
                    {selectedDataSource.connectorRef ? ` · ${selectedDataSource.connectorRef}` : ''}
                  </WizardCode>
                ),
              },
              {
                label: t('designer.binding.connect.primaryKey'),
                value: <WizardCode>{selectedDataSource.primaryKey ?? 'id'}</WizardCode>,
              },
              {
                label: t('designer.binding.connect.fields'),
                value: selectedDataSource.fields.length > 0
                  ? fieldList(selectedDataSource.fields)
                  : suggestedFields.length > 0
                    ? fillWizardTemplate(t('designer.binding.connect.fieldsWillFill'), { fields: fieldList(suggestedFields) })
                    : t('designer.binding.connect.fieldsOnApply'),
              },
            ]}
          />
        </FormSection>
      ) : dataSourceOptions.length === 0 ? (
        <WizardNotice tone="info">{t('designer.binding.connect.empty')}</WizardNotice>
      ) : null}
    </div>
  );
};
