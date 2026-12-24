import React, { useState } from 'react';
import { DisplayDate } from '../../../../core/culture/displayDate';
import { AppButton, UiChip } from '../../../../shared/ui';
import { UiSwitch } from '../../../../shared/ui/UiSwitch';
import { UiSelectMenu } from '../../../../shared/ui/UiSelectMenu';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  useApiCatalogCallLogQuery,
  useApiCatalogOperationsQuery,
  useApiCatalogSettingsQuery,
  useSetApiCatalogAttachedMutation,
  useSetApiCatalogEnabledMutation,
  useSetApiOperationOverrideMutation,
} from '../../../../shared/api/queries/apiCatalog';
import {
  OPERATION_RISKS,
  compareRisk,
  type ApiCatalogOperationDto,
  type OperationRisk,
} from '../../../../shared/api/contracts/api-catalog/types';
import { SettingsFormGroup, SettingsToggleField } from '../form/SettingsFormPrimitives';
import { ApiCatalogQuotasPanel } from './ApiCatalogQuotasPanel';

/**
 * #321 — Settings → API catalog: master switch for EndO doing things in the app, attach/detach
 * of catalogs, per-operation overrides (disable, stricter risk), call quotas (#582) and the call log.
 */

const K = 'settings.forms.apiCatalog';

const RISK_COLOR: Record<OperationRisk, 'success' | 'warning' | 'danger'> = {
  read: 'success',
  write: 'warning',
  sensitive: 'danger',
};

const OUTCOME_COLOR = { ok: 'success', refused: 'warning', error: 'danger', replayed: 'accent' } as const;

const CONTRACT_DEFAULT = '__contract__';

const OperationRow: React.FC<{ operation: ApiCatalogOperationDto }> = ({ operation }) => {
  const t = useSettingsFormT();
  const save = useSetApiOperationOverrideMutation();
  const stricter = OPERATION_RISKS.filter((risk) => compareRisk(risk, operation.risk) > 0);
  const options = [
    { id: CONTRACT_DEFAULT, textValue: t(`${K}.risk.contract`), content: t(`${K}.risk.contract`) },
    ...stricter.map((risk) => ({ id: risk, textValue: t(`${K}.risk.${risk}`), content: t(`${K}.risk.${risk}`) })),
  ];
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" data-testid={`api-catalog-operation-${operation.id}`}>
      <UiSwitch
        isSelected={!operation.disabled}
        isDisabled={save.isPending}
        aria-label={t(`${K}.operations.enabled`)}
        onChange={(enabled) => save.mutate({ operationId: operation.id, disabled: !enabled, risk: operation.overrideRisk })}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{t(operation.titleKey)}</p>
        <p className="truncate font-mono text-[11px] text-slate-500" dir="ltr">{operation.id} · {operation.method} {operation.path}</p>
      </div>
      <UiChip size="sm" variant="soft" color={RISK_COLOR[operation.effectiveRisk]}>{t(`${K}.risk.${operation.effectiveRisk}`)}</UiChip>
      {stricter.length > 0 ? (
        <UiSelectMenu
          ariaLabel={t(`${K}.operations.riskOverride`)}
          className="w-36"
          size="sm"
          isDisabled={save.isPending}
          selectedKey={operation.overrideRisk ?? CONTRACT_DEFAULT}
          options={options}
          onSelectionChange={(key) => save.mutate({
            operationId: operation.id,
            disabled: operation.disabled,
            risk: key === CONTRACT_DEFAULT ? null : key as OperationRisk,
          })}
        />
      ) : null}
    </li>
  );
};

const CallLog: React.FC = () => {
  const t = useSettingsFormT();
  const [page, setPage] = useState(1);
  const query = useApiCatalogCallLogQuery(page);
  const data = query.data;
  const pageCount = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1;
  if (query.isError) return <p className="text-sm text-rose-700">{t(`${K}.loadError`)}</p>;
  if (!data) return <p className="text-sm text-slate-500">{t(`${K}.loading`)}</p>;
  if (data.items.length === 0) return <p className="text-sm text-slate-500">{t(`${K}.callLog.empty`)}</p>;
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-slate-100" data-testid="api-catalog-call-log">
        {data.items.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-xs">
            <span className="tabular-nums text-slate-500"><DisplayDate value={row.createdAt} withTime /></span>
            <span className="font-medium text-slate-700">{row.username ?? `#${row.userId}`}</span>
            {row.programName ? <bdi className="text-amber-700">{t(`${K}.callLog.program`).replace('{name}', () => row.programName!)}</bdi> : null}
            <span className="min-w-0 flex-1 truncate font-mono text-slate-600" dir="ltr" title={row.argsRedacted ?? undefined}>{row.operationId}</span>
            <span className="text-slate-500">{t(`${K}.approval.${row.approval}`)}</span>
            <UiChip size="sm" variant="soft" color={OUTCOME_COLOR[row.outcome]}>{t(`${K}.outcome.${row.outcome}`)}</UiChip>
            <span className="tabular-nums text-slate-500" dir="ltr">{row.statusCode ?? '—'} · {row.durationMs ?? 0} ms</span>
          </li>
        ))}
      </ul>
      {pageCount > 1 ? (
        <div className="flex items-center gap-2">
          <AppButton intent="secondary" size="sm" isDisabled={page <= 1} onClick={() => setPage(page - 1)}>{t(`${K}.callLog.previous`)}</AppButton>
          <span className="text-xs tabular-nums text-slate-500">{page} / {pageCount}</span>
          <AppButton intent="secondary" size="sm" isDisabled={page >= pageCount} onClick={() => setPage(page + 1)}>{t(`${K}.callLog.next`)}</AppButton>
        </div>
      ) : null}
    </div>
  );
};

export const ApiCatalogSettingsSection: React.FC = () => {
  const t = useSettingsFormT();
  const settings = useApiCatalogSettingsQuery();
  const operations = useApiCatalogOperationsQuery();
  const setEnabled = useSetApiCatalogEnabledMutation();
  const setAttached = useSetApiCatalogAttachedMutation();

  if (settings.isError) return <p className="text-sm text-rose-700">{t(`${K}.loadError`)}</p>;
  if (!settings.data) return <p className="text-sm text-slate-500">{t(`${K}.loading`)}</p>;

  return (
    <div className="flex flex-col gap-8" data-testid="api-catalog-settings">
      <SettingsFormGroup sectionId="api-catalog" title={t(`${K}.layer.title`)} description={t(`${K}.layer.description`)}>
        <SettingsToggleField
          id="api-catalog-enabled"
          checked={settings.data.enabled}
          disabled={setEnabled.isPending}
          onChange={(enabled) => setEnabled.mutate(enabled)}
          title={t(`${K}.layer.enabled`)}
          description={t(`${K}.layer.enabledHint`)}
        />
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="api-catalog" title={t(`${K}.catalogs.title`)} description={t(`${K}.catalogs.description`)} divided>
        <ul className="divide-y divide-slate-100">
          {settings.data.catalogs.map((catalog) => (
            <li key={catalog.id} className="flex items-center gap-3 py-2" data-testid={`api-catalog-catalog-${catalog.id}`}>
              <UiSwitch
                isSelected={catalog.attached}
                isDisabled={setAttached.isPending || !settings.data.enabled}
                aria-label={t(`${K}.catalogs.attached`)}
                onChange={(attached) => setAttached.mutate({ catalogId: catalog.id, attached })}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-800">{t(catalog.titleKey)}</p>
                <p className="text-xs text-slate-500">
                  {t(`${K}.catalogs.operationCount`).replaceAll('{count}', String(catalog.operationCount))}
                </p>
              </div>
              <UiChip size="sm" variant="soft" color={catalog.attached ? 'success' : 'default'}>
                {catalog.attached ? t(`${K}.catalogs.attached`) : t(`${K}.catalogs.detached`)}
              </UiChip>
            </li>
          ))}
        </ul>
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="api-catalog" title={t(`${K}.operations.title`)} description={t(`${K}.operations.description`)} divided>
        {operations.data ? (
          <ul className="divide-y divide-slate-100">
            {operations.data.map((operation) => <OperationRow key={operation.id} operation={operation} />)}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">{operations.isError ? t(`${K}.loadError`) : t(`${K}.loading`)}</p>
        )}
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="api-catalog" title={t(`${K}.quotas.title`)} description={t(`${K}.quotas.description`)} divided>
        <ApiCatalogQuotasPanel />
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="api-catalog" title={t(`${K}.callLog.title`)} description={t(`${K}.callLog.description`)} divided>
        <CallLog />
      </SettingsFormGroup>
    </div>
  );
};

export default ApiCatalogSettingsSection;
