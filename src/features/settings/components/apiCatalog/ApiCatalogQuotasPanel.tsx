import React, { useState } from 'react';
import { Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import {
  AppButton,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FeatureToggleField,
  UiChip,
  UiInput,
  UiSelect,
} from '../../../../shared/ui';
import { UiSwitch } from '../../../../shared/ui/UiSwitch';
import { formatQueryError } from '../../../../shared/api/client';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  useApiCatalogQuotasQuery,
  useDeleteApiCatalogQuotaMutation,
  useSaveApiCatalogQuotaMutation,
} from '../../../../shared/api/queries/apiCatalog';
import {
  API_CATALOG_QUOTA_MAX_WINDOW_SECONDS,
  API_CATALOG_QUOTA_PATTERN,
  API_CATALOG_QUOTA_SCOPE_KINDS,
  API_CATALOG_QUOTA_TARGETS,
  type ApiCatalogQuotaDto,
  type ApiCatalogQuotaInput,
  type ApiCatalogQuotaScopeKind,
  type ApiCatalogQuotaTarget,
} from '../../../../shared/api/contracts/api-catalog/types';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SettingsField,
} from '../form/SettingsFormPrimitives';

/** #582 — Settings → API catalog → Call quotas: list, add, edit and delete quota rules. */

const K = 'settings.forms.apiCatalog.quotas';

export const QUOTA_WINDOW_UNITS = [
  { id: 'days', seconds: 86_400 },
  { id: 'hours', seconds: 3_600 },
  { id: 'minutes', seconds: 60 },
  { id: 'seconds', seconds: 1 },
] as const;
type WindowUnit = typeof QUOTA_WINDOW_UNITS[number]['id'];

/** Largest unit that divides the window evenly, so 3600 shows as "1 hour" and 90 as "90 seconds". */
export const splitQuotaWindow = (windowSeconds: number): { amount: number; unit: WindowUnit } => {
  const unit = QUOTA_WINDOW_UNITS.find((candidate) => windowSeconds % candidate.seconds === 0) ?? QUOTA_WINDOW_UNITS[3];
  return { amount: windowSeconds / unit.seconds, unit: unit.id };
};

const unitSeconds = (unit: WindowUnit) => QUOTA_WINDOW_UNITS.find((candidate) => candidate.id === unit)?.seconds ?? 1;

type QuotaForm = {
  scopeKind: ApiCatalogQuotaScopeKind;
  scopeValue: string;
  target: ApiCatalogQuotaTarget;
  pattern: string;
  maxCalls: string;
  windowAmount: string;
  windowUnit: WindowUnit;
  enabled: boolean;
};

const EMPTY_FORM: QuotaForm = {
  scopeKind: 'everyone',
  scopeValue: '',
  target: 'operation',
  pattern: '*',
  maxCalls: '100',
  windowAmount: '1',
  windowUnit: 'hours',
  enabled: true,
};

const formFromQuota = (quota: ApiCatalogQuotaDto): QuotaForm => {
  const window = splitQuotaWindow(quota.windowSeconds);
  return {
    scopeKind: quota.scopeKind,
    scopeValue: quota.scopeValue,
    target: quota.target,
    pattern: quota.pattern,
    maxCalls: String(quota.maxCalls),
    windowAmount: String(window.amount),
    windowUnit: window.unit,
    enabled: quota.enabled,
  };
};

const toPositiveInt = (value: string): number | null => (/^[1-9][0-9]*$/.test(value.trim()) ? Number(value.trim()) : null);

/** Same rules as `quotaBodySchema` on the server; returns the translation-key suffix of the first problem. */
export const validateQuotaForm = (form: QuotaForm): { input: ApiCatalogQuotaInput } | { error: string } => {
  const scopeValue = form.scopeKind === 'everyone' ? '' : form.scopeValue.trim();
  if (form.scopeKind === 'role' && !/^[A-Za-z0-9_-]{1,128}$/.test(scopeValue)) return { error: 'errors.role' };
  if (form.scopeKind === 'user' && !/^[1-9][0-9]{0,18}$/.test(scopeValue)) return { error: 'errors.user' };
  const pattern = form.pattern.trim();
  if (!pattern || pattern.length > 200 || !API_CATALOG_QUOTA_PATTERN.test(pattern)) return { error: 'errors.pattern' };
  const maxCalls = toPositiveInt(form.maxCalls);
  if (maxCalls === null || maxCalls > 1_000_000) return { error: 'errors.maxCalls' };
  const amount = toPositiveInt(form.windowAmount);
  const windowSeconds = amount === null ? null : amount * unitSeconds(form.windowUnit);
  if (windowSeconds === null || windowSeconds > API_CATALOG_QUOTA_MAX_WINDOW_SECONDS) return { error: 'errors.window' };
  return {
    input: { scopeKind: form.scopeKind, scopeValue, target: form.target, pattern, maxCalls, windowSeconds, enabled: form.enabled },
  };
};

const QuotaFormModal: React.FC<{
  quota: ApiCatalogQuotaDto | null;
  onClose: () => void;
}> = ({ quota, onClose }) => {
  const t = useSettingsFormT();
  const save = useSaveApiCatalogQuotaMutation();
  const [form, setForm] = useState<QuotaForm>(() => (quota ? formFromQuota(quota) : EMPTY_FORM));
  const [error, setError] = useState<string | null>(null);
  const patch = (next: Partial<QuotaForm>) => setForm((current) => ({ ...current, ...next }));

  const onSubmit = () => {
    const result = validateQuotaForm(form);
    if ('error' in result) {
      setError(t(`${K}.${result.error}`));
      return;
    }
    setError(null);
    save.mutate(
      { id: quota?.id ?? null, quota: result.input },
      { onSuccess: onClose, onError: (err) => setError(formatQueryError(err, t(`${K}.errors.save`))) },
    );
  };

  return (
    <CreateEditModalShell
      size="2xl"
      title={quota ? t(`${K}.editTitle`) : t(`${K}.createTitle`)}
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} isDisabled={save.isPending}>
            <X className="h-3.5 w-3.5" />
            {t(`${K}.cancel`)}
          </AppButton>
          <AppButton intent="primary" size="sm" onClick={onSubmit} isDisabled={save.isPending} data-testid="api-catalog-quota-save">
            {quota ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {quota ? t(`${K}.save`) : t(`${K}.create`)}
          </AppButton>
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS} data-testid="api-catalog-quota-form">
        {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700" role="alert">{error}</p> : null}
        <section className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
          <SettingsField label={t(`${K}.fields.scopeKind`)} labelBand={false}>
            <UiSelect
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              ariaLabel={t(`${K}.fields.scopeKind`)}
              value={form.scopeKind}
              onChange={(event) => patch({ scopeKind: event.target.value as ApiCatalogQuotaScopeKind, scopeValue: '' })}
            >
              {API_CATALOG_QUOTA_SCOPE_KINDS.map((kind) => <option key={kind} value={kind}>{t(`${K}.scope.${kind}`)}</option>)}
            </UiSelect>
          </SettingsField>
          {form.scopeKind !== 'everyone' ? (
            <SettingsField label={t(`${K}.fields.scopeValue.${form.scopeKind}`)} hint={t(`${K}.fields.scopeValueHint.${form.scopeKind}`)} labelBand={false}>
              <UiInput
                size="sm"
                className={SETTINGS_CONTROL_CLASS}
                ariaLabel={t(`${K}.fields.scopeValue.${form.scopeKind}`)}
                dir="ltr"
                value={form.scopeValue}
                onChange={(event) => patch({ scopeValue: event.target.value })}
              />
            </SettingsField>
          ) : <div aria-hidden />}
          <SettingsField label={t(`${K}.fields.target`)} labelBand={false}>
            <UiSelect
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              ariaLabel={t(`${K}.fields.target`)}
              value={form.target}
              onChange={(event) => patch({ target: event.target.value as ApiCatalogQuotaTarget })}
            >
              {API_CATALOG_QUOTA_TARGETS.map((target) => <option key={target} value={target}>{t(`${K}.target.${target}`)}</option>)}
            </UiSelect>
          </SettingsField>
          <SettingsField label={t(`${K}.fields.pattern`)} hint={t(`${K}.fields.patternHint.${form.target}`)} labelBand={false}>
            <UiInput
              size="sm"
              className={`${SETTINGS_CONTROL_CLASS} font-mono`}
              ariaLabel={t(`${K}.fields.pattern`)}
              dir="ltr"
              value={form.pattern}
              onChange={(event) => patch({ pattern: event.target.value })}
            />
          </SettingsField>
          <SettingsField label={t(`${K}.fields.maxCalls`)} labelBand={false}>
            <UiInput
              size="sm"
              type="number"
              min={1}
              className={SETTINGS_CONTROL_CLASS}
              ariaLabel={t(`${K}.fields.maxCalls`)}
              dir="ltr"
              value={form.maxCalls}
              onChange={(event) => patch({ maxCalls: event.target.value })}
            />
          </SettingsField>
          <SettingsField label={t(`${K}.fields.window`)} hint={t(`${K}.fields.windowHint`)} labelBand={false}>
            <div className="flex gap-2">
              <UiInput
                size="sm"
                type="number"
                min={1}
                className={`${SETTINGS_CONTROL_CLASS} w-24`}
                ariaLabel={t(`${K}.fields.windowAmount`)}
                dir="ltr"
                value={form.windowAmount}
                onChange={(event) => patch({ windowAmount: event.target.value })}
              />
              <UiSelect
                size="sm"
                className={`${SETTINGS_CONTROL_CLASS} flex-1`}
                ariaLabel={t(`${K}.fields.windowUnit`)}
                value={form.windowUnit}
                onChange={(event) => patch({ windowUnit: event.target.value as WindowUnit })}
              >
                {QUOTA_WINDOW_UNITS.map((unit) => <option key={unit.id} value={unit.id}>{t(`${K}.unit.${unit.id}`)}</option>)}
              </UiSelect>
            </div>
          </SettingsField>
        </section>
        <FeatureToggleField
          id="api-catalog-quota-enabled"
          checked={form.enabled}
          onChange={(enabled) => patch({ enabled })}
          title={t(`${K}.fields.enabled`)}
          description={t(`${K}.fields.enabledHint`)}
        />
      </div>
    </CreateEditModalShell>
  );
};

const describeScope = (t: (key: string) => string, quota: ApiCatalogQuotaDto) => (
  quota.scopeKind === 'everyone'
    ? t(`${K}.scope.everyone`)
    : t(`${K}.scopeLine.${quota.scopeKind}`).replaceAll('{value}', quota.scopeValue)
);

export const describeQuotaLimit = (t: (key: string) => string, quota: Pick<ApiCatalogQuotaDto, 'maxCalls' | 'windowSeconds'>) => {
  const window = splitQuotaWindow(quota.windowSeconds);
  return t(`${K}.limitLine`)
    .replaceAll('{count}', String(quota.maxCalls))
    .replaceAll('{window}', t(`${K}.windowShort.${window.unit}`).replaceAll('{count}', String(window.amount)));
};

const QuotaRow: React.FC<{
  quota: ApiCatalogQuotaDto;
  onEdit: () => void;
  onDelete: () => void;
}> = ({ quota, onEdit, onDelete }) => {
  const t = useSettingsFormT();
  const save = useSaveApiCatalogQuotaMutation();
  const { id, updatedAt: _updatedAt, ...input } = quota;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" data-testid={`api-catalog-quota-${id}`}>
      <UiSwitch
        isSelected={quota.enabled}
        isDisabled={save.isPending}
        aria-label={t(`${K}.fields.enabled`)}
        onChange={(enabled) => save.mutate({ id, quota: { ...input, enabled } })}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">
          {describeScope(t, quota)} · {describeQuotaLimit(t, quota)}
        </p>
        <p className="truncate font-mono text-[11px] text-slate-500" dir="ltr">{quota.pattern}</p>
      </div>
      <UiChip size="sm" variant="soft" color={quota.target === 'proxy' ? 'accent' : 'default'}>{t(`${K}.target.${quota.target}`)}</UiChip>
      <AppButton
        size="icon-sm"
        className="text-slate-600 hover:bg-slate-100"
        aria-label={t(`${K}.edit`)}
        title={t(`${K}.edit`)}
        onClick={onEdit}
      >
        <Pencil className="h-4 w-4" />
      </AppButton>
      <AppButton
        size="icon-sm"
        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
        aria-label={t(`${K}.delete`)}
        title={t(`${K}.delete`)}
        onClick={onDelete}
      >
        <Trash2 className="h-4 w-4" />
      </AppButton>
    </li>
  );
};

export const ApiCatalogQuotasPanel: React.FC = () => {
  const t = useSettingsFormT();
  const quotas = useApiCatalogQuotasQuery();
  const remove = useDeleteApiCatalogQuotaMutation();
  const [editing, setEditing] = useState<{ quota: ApiCatalogQuotaDto | null } | null>(null);
  const [deleting, setDeleting] = useState<ApiCatalogQuotaDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const closeDelete = () => { setDeleting(null); setDeleteError(null); };
  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: closeDelete,
      onError: (err) => setDeleteError(formatQueryError(err, t(`${K}.errors.delete`))),
    });
  };

  return (
    <div className="space-y-3" data-testid="api-catalog-quotas">
      <div>
        <AppButton intent="create" size="sm" onClick={() => setEditing({ quota: null })} data-testid="api-catalog-quota-add">
          <Plus className="h-3.5 w-3.5" />
          {t(`${K}.add`)}
        </AppButton>
      </div>
      {quotas.isError ? <p className="text-sm text-rose-700">{t('settings.forms.apiCatalog.loadError')}</p> : null}
      {!quotas.data && !quotas.isError ? <p className="text-sm text-slate-500">{t('settings.forms.apiCatalog.loading')}</p> : null}
      {quotas.data && quotas.data.length === 0 ? <p className="text-sm text-slate-500">{t(`${K}.empty`)}</p> : null}
      {quotas.data && quotas.data.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {quotas.data.map((quota) => (
            <QuotaRow
              key={quota.id}
              quota={quota}
              onEdit={() => setEditing({ quota })}
              onDelete={() => setDeleting(quota)}
            />
          ))}
        </ul>
      ) : null}

      {editing ? <QuotaFormModal quota={editing.quota} onClose={() => setEditing(null)} /> : null}

      {deleting ? (
        <ConfirmDialogShell
          size="md"
          title={t(`${K}.deleteTitle`)}
          icon={<Trash2 className="h-4 w-4" />}
          onClose={closeDelete}
          onConfirm={confirmDelete}
          confirmLabel={t(`${K}.delete`)}
          cancelLabel={t(`${K}.cancel`)}
          isConfirming={remove.isPending}
          error={deleteError}
        >
          <DestructiveConfirmBody
            dir="auto"
            question={t(`${K}.deleteQuestion`)}
            warning={t(`${K}.deleteWarning`)}
            entityName={`${describeScope(t, deleting)} · ${describeQuotaLimit(t, deleting)}`}
            entityDetail={<span dir="ltr" className="font-mono">{deleting.pattern}</span>}
          />
        </ConfirmDialogShell>
      ) : null}
    </div>
  );
};
