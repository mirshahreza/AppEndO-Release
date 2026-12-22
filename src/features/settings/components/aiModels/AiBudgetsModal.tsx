import React, { useEffect, useMemo, useState } from 'react';
import { Coins, Plus, Save, Trash2 } from 'lucide-react';
import { useCultureT } from '../../../../core/culture/CultureContext';
import {
  AI_BUDGET_PERIODS,
  AI_BUDGET_SCOPES,
  amountToMicros,
  microsToAmount,
  type AiBudgetPeriod,
  type AiBudgetRule,
  type AiBudgetScope,
} from '../../../../shared/api/contracts/ai/aiCost';
import { formatDeleteErrorMessage } from '../../../../shared/api/mutationErrorMessage';
import { useAiBudgetsQuery, useReplaceAiBudgetsMutation } from '../../../../shared/api/queries/aiCost';
import {
  AppButton,
  AppTableGrid,
  QueryErrorPanel,
  UiInput,
  UiSelect,
  type AppTableGridColumnDef,
} from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import {
  APP_TABLE_GRID_ACTION_CELL_CLASS,
  APP_TABLE_GRID_ACTION_HEADER_CLASS,
  ICON_ACTION_BUTTON_SM_CLASS,
  ICON_ACTION_DELETE_CLASS,
} from '../../../../shared/ui/surfaceClasses';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS } from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  rowActionLabel,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

/**
 * #31 decision 28 — Settings → AI Models → Budgets: spend limits per user or role per day, week
 * or month. When a user's spend reaches a limit, the assistant answers politely that the budget is
 * spent and admins get one notification for that period.
 */

type DraftRule = {
  rowKey: string;
  id: string;
  scope: AiBudgetScope;
  target: string;
  period: AiBudgetPeriod;
  /** The limit in currency units, as typed. */
  limit: string;
};

type AiBudgetsModalProps = {
  open: boolean;
  /** Currency of the model prices (budgets use the same currency). */
  currency: string;
  onClose: () => void;
  onSaved: () => void;
};

let nextRowKey = 0;
const newRowKey = (): string => {
  nextRowKey += 1;
  return `budget-row-${nextRowKey}`;
};

const toDraft = (rule: AiBudgetRule): DraftRule => ({
  rowKey: newRowKey(),
  id: rule.id,
  scope: rule.scope,
  target: rule.target,
  period: rule.period,
  limit: String(microsToAmount(rule.limitMicros)),
});

const freeRuleId = (rows: readonly DraftRule[]): string => {
  const taken = new Set(rows.map((row) => row.id));
  let index = rows.length + 1;
  while (taken.has(`budget-${index}`)) index += 1;
  return `budget-${index}`;
};

const toRule = (row: DraftRule): AiBudgetRule => ({
  id: row.id,
  scope: row.scope,
  target: row.target.trim(),
  period: row.period,
  limitMicros: amountToMicros(Number(row.limit)),
});

export const AiBudgetsModal: React.FC<AiBudgetsModalProps> = ({ open, currency, onClose, onSaved }) => {
  const t = useCultureT();
  const budgetsQuery = useAiBudgetsQuery({ enabled: open });
  const replaceBudgets = useReplaceAiBudgetsMutation();
  const [rows, setRows] = useState<DraftRule[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setRows((budgetsQuery.data ?? []).map(toDraft));
  }, [open, budgetsQuery.data]);

  const update = (rowKey: string, patch: Partial<DraftRule>) => {
    setRows((current) => current.map((row) => (row.rowKey === rowKey ? { ...row, ...patch } : row)));
  };

  const remove = (rowKey: string) => setRows((current) => current.filter((row) => row.rowKey !== rowKey));

  const columns = useMemo((): AppTableGridColumnDef<DraftRule>[] => [
    {
      id: 'scope',
      card: { role: 'meta' },
      label: t('settings.ai.budgets.scope'),
      width: 130,
      sort: false,
      renderCell: (row) => (
        <UiSelect
          size="sm"
          className="block w-full min-w-0"
          value={row.scope}
          ariaLabel={t('settings.ai.budgets.scope')}
          onChange={(event) => update(row.rowKey, { scope: event.target.value as AiBudgetScope, target: '' })}
        >
          {AI_BUDGET_SCOPES.map((scope) => (
            <option key={scope} value={scope}>{t(`settings.ai.budgets.scope.${scope}`)}</option>
          ))}
        </UiSelect>
      ),
    },
    {
      id: 'target',
      card: { role: 'meta' },
      label: t('settings.ai.budgets.target'),
      cellClassName: 'min-w-0',
      sort: false,
      renderCell: (row) => (
        <UiInput
          dir="ltr"
          size="sm"
          autoDir={false}
          aiAssist={false}
          className="block w-full min-w-0"
          value={row.target}
          placeholder={t(row.scope === 'user' ? 'settings.ai.budgets.target.userPlaceholder' : 'settings.ai.budgets.target.rolePlaceholder')}
          ariaLabel={t('settings.ai.budgets.target')}
          onChange={(event) => update(row.rowKey, { target: event.target.value })}
        />
      ),
    },
    {
      id: 'period',
      card: { role: 'meta' },
      label: t('settings.ai.budgets.period'),
      width: 130,
      sort: false,
      renderCell: (row) => (
        <UiSelect
          size="sm"
          className="block w-full min-w-0"
          value={row.period}
          ariaLabel={t('settings.ai.budgets.period')}
          onChange={(event) => update(row.rowKey, { period: event.target.value as AiBudgetPeriod })}
        >
          {AI_BUDGET_PERIODS.map((period) => (
            <option key={period} value={period}>{t(`settings.ai.budgets.period.${period}`)}</option>
          ))}
        </UiSelect>
      ),
    },
    {
      id: 'limit',
      card: { role: 'meta' },
      label: `${t('settings.ai.budgets.limit')} (${currency})`,
      width: 150,
      sort: false,
      renderCell: (row) => (
        <UiInput
          dir="ltr"
          size="sm"
          type="number"
          autoDir={false}
          aiAssist={false}
          className="block w-full min-w-0"
          value={row.limit}
          ariaLabel={t('settings.ai.budgets.limit')}
          onChange={(event) => update(row.rowKey, { limit: event.target.value })}
        />
      ),
    },
    {
      id: 'actions',
      label: '',
      width: 44,
      headerClassName: APP_TABLE_GRID_ACTION_HEADER_CLASS,
      cellClassName: APP_TABLE_GRID_ACTION_CELL_CLASS,
      sort: false,
      filter: false,
      renderCell: (row) => (
        <AppButton
          size="icon-sm"
          className={cn(ICON_ACTION_BUTTON_SM_CLASS, ICON_ACTION_DELETE_CLASS)}
          aria-label={rowActionLabel(t('settings.ai.budgets.remove'), row.target)}
          title={rowActionLabel(t('settings.ai.budgets.remove'), row.target)}
          onClick={() => remove(row.rowKey)}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </AppButton>
      ),
    },
  ], [currency, t]);

  if (!open) return null;

  // Saving replaces every rule: never offer it before the saved rules are on screen.
  const isLoaded = budgetsQuery.isSuccess;
  const isSaving = replaceBudgets.isPending;

  const addRule = () => setRows((current) => [
    ...current,
    { rowKey: newRowKey(), id: freeRuleId(current), scope: 'user', target: '', period: 'month', limit: '' },
  ]);

  const save = async () => {
    setError(null);
    const invalid = rows.find((row) => !row.target.trim() || !(Number(row.limit) > 0));
    if (invalid) {
      setError(t('settings.ai.budgets.incomplete'));
      return;
    }
    try {
      await replaceBudgets.mutateAsync(rows.map(toRule));
      onSaved();
    } catch (saveError) {
      setError(formatDeleteErrorMessage(saveError, t, 'settings.dialog.saveFailed'));
    }
  };

  return (
    <CreateEditModalShell
      size="3xl"
      title={(
        <SettingsDialogTitle icon={<Coins className="h-4 w-4 text-amber-600" />}>
          {t('settings.ai.budgets.title')}
        </SettingsDialogTitle>
      )}
      ariaLabel={t('settings.ai.budgets.title')}
      {...settingsDialogCloseProps(isSaving, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={() => { void save(); }}
            isBusy={isSaving}
            disabled={!isLoaded}
            icon={<Save className="h-3.5 w-3.5" aria-hidden />}
            label={t('actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('settings.ai.budgets.description')}</p>
        <SettingsDialogError message={error} />
        {budgetsQuery.isError ? (
          <QueryErrorPanel
            message={t('settings.ai.budgets.loadFailed')}
            onRetry={() => void budgetsQuery.refetch()}
            isRetrying={budgetsQuery.isFetching}
          />
        ) : rows.length > 0 ? (
          <AppTableGrid
            chrome="hero"
            size="xs"
            ariaLabel={t('settings.ai.budgets.title')}
            scrollOwner="panel"
            stickyHeader={false}
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.rowKey}
            getCardRowActions={(row) => [{
              id: 'remove',
              label: t('settings.ai.budgets.remove'),
              icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
              intent: 'delete',
              cardLabeled: true,
              onClick: () => remove((row as DraftRule).rowKey),
            }]}
          />
        ) : (
          <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
            {budgetsQuery.isLoading ? t('settings.ai.budgets.loading') : t('settings.ai.budgets.empty')}
          </p>
        )}
        <div>
          <AppButton type="button" size="sm" intent="secondary" onClick={addRule} disabled={!isLoaded || isSaving}>
            <Plus className="h-3.5 w-3.5" />
            {t('settings.ai.budgets.add')}
          </AppButton>
        </div>
      </div>
    </CreateEditModalShell>
  );
};
