import React, { useMemo, useState } from 'react';
import { OctagonX, Play } from 'lucide-react';
import { useCulture } from '../../../../core/culture/CultureContext';
import { cn } from '../../../../lib/utils';
import {
  AGENT_STOP_REASON_MAX_CHARS,
  AGENT_STOP_SCOPES,
  type AgentStop,
  type AgentStopScope,
} from '../../../../shared/api/contracts/ai/agentStop';
import {
  useAgentStopsQuery,
  useAgentStopUsersQuery,
  useLiftAgentStopMutation,
  useStopAgentsMutation,
  type AgentStopUser,
} from '../../../../shared/api/queries/aiAgentStops';
import {
  AppButton,
  AppTableGrid,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  QueryErrorPanel,
  UiCombobox,
  UiInput,
  UiSelect,
  type AppTableGridColumnDef,
} from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { SettingsDialogCancelButton, SettingsDialogTitle } from '../form/SettingsDialogParts';

/**
 * #203 — Settings → AI Models → Emergency stop: keeps the assistant from working for everyone, for
 * one package or for one user, and lifts it again.
 */

const FIELD_LABEL_CLASS = cn('mb-1 block text-xs font-semibold', TEXT_SECONDARY_CLASS);

const AiEmergencyStopContent: React.FC = () => {
  const { t, locale } = useCulture();
  const query = useAgentStopsQuery();
  const stop = useStopAgentsMutation();
  const lift = useLiftAgentStopMutation();
  const [scope, setScope] = useState<AgentStopScope>('all');
  const [packageId, setPackageId] = useState('');
  const [user, setUser] = useState<AgentStopUser | null>(null);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [lifting, setLifting] = useState<AgentStop | null>(null);
  const [failed, setFailed] = useState(false);
  // The name of the chosen user stays in the field and is no new search.
  const users = useAgentStopUsersQuery(user && search === user.username ? '' : search.trim(), scope === 'user');

  const targetOf = (row: AgentStop): string => (
    row.scope === 'all' ? t('settings.ai.stops.scope.all') : row.targetLabel ?? (row.scope === 'user' ? `#${row.targetKey}` : row.targetKey)
  );

  const columns = useMemo((): AppTableGridColumnDef<AgentStop>[] => [
    { id: 'target', label: t('settings.ai.stops.scope'), isRowHeader: true, sort: false, renderCell: (row) => <bdi className="font-semibold text-rose-700">{targetOf(row)}</bdi> },
    { id: 'scope', label: '', width: 110, sort: false, card: { role: 'meta' }, renderCell: (row) => (row.scope === 'all' ? null : t(`settings.ai.stops.scope.${row.scope}`)) },
    { id: 'reason', label: t('settings.ai.stops.reason'), sort: false, card: { role: 'meta' }, renderCell: (row) => <bdi>{row.reason ?? ''}</bdi> },
    { id: 'by', label: t('settings.ai.stops.by'), width: 130, sort: false, card: { role: 'meta' }, renderCell: (row) => <bdi>{row.createdByLabel ?? ''}</bdi> },
    { id: 'since', label: t('settings.ai.stops.since'), width: 160, sort: false, card: { role: 'meta' }, renderCell: (row) => new Date(row.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) },
    {
      id: 'lift', label: t('settings.ai.stops.lift'), width: 80, sort: false,
      renderCell: (row) => (
        <AppButton
          intent="secondary"
          size="icon-sm"
          aria-label={t('settings.ai.stops.liftNamed').replace('{target}', () => targetOf(row))}
          title={t('settings.ai.stops.lift')}
          onClick={() => { setFailed(false); setLifting(row); }}
        >
          <Play className="h-3.5 w-3.5 text-emerald-600" />
        </AppButton>
      ),
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [locale, t]);

  if (query.isLoading) return <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.stops.loading')}</p>;
  if (query.isError || !query.data) {
    return <QueryErrorPanel message={t('settings.ai.stops.loadFailed')} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />;
  }

  const { items, packages } = query.data;
  const targetKey = scope === 'package' ? packageId : scope === 'user' ? user?.id ?? '' : '';
  const targetName = scope === 'package' ? packageId : scope === 'user' ? user?.username ?? '' : t('settings.ai.stops.scope.all');
  const isReady = scope === 'all' || targetKey !== '';
  const isStopped = items.some((item) => item.scope === scope && item.targetKey === targetKey);
  const found = users.data ?? [];
  const userItems = (user && !found.some((item) => item.id === user.id) ? [user, ...found] : found)
    .map((item) => ({ id: item.id, textValue: item.username }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <span className={FIELD_LABEL_CLASS}>{t('settings.ai.stops.scope')}</span>
          <UiSelect
            size="sm"
            className="block w-full min-w-0"
            value={scope}
            ariaLabel={t('settings.ai.stops.scope')}
            onChange={(event) => setScope(event.target.value as AgentStopScope)}
          >
            {AGENT_STOP_SCOPES.map((item) => <option key={item} value={item}>{t(`settings.ai.stops.scope.${item}`)}</option>)}
          </UiSelect>
        </div>
        {scope === 'package' ? (
          <div>
            <span className={FIELD_LABEL_CLASS}>{t('settings.ai.stops.package')}</span>
            <UiSelect
              size="sm"
              className="block w-full min-w-0"
              value={packageId}
              ariaLabel={t('settings.ai.stops.package')}
              onChange={(event) => setPackageId(event.target.value)}
            >
              <option value="">{t('settings.ai.stops.choosePackage')}</option>
              {packages.map((item) => <option key={item} value={item}>{item}</option>)}
            </UiSelect>
          </div>
        ) : null}
        {scope === 'user' ? (
          <div>
            <span className={FIELD_LABEL_CLASS}>{t('settings.ai.stops.user')}</span>
            <UiCombobox
              size="sm"
              className="block w-full min-w-0"
              value={user?.id ?? ''}
              items={userItems}
              placeholder={t('settings.ai.stops.chooseUser')}
              ariaLabel={t('settings.ai.stops.user')}
              isLoading={users.isFetching}
              onInputValueChange={setSearch}
              onChange={(event) => {
                const chosen = userItems.find((item) => item.id === event.target.value);
                setUser(chosen ? { id: chosen.id, username: chosen.textValue } : null);
              }}
            />
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <span className={FIELD_LABEL_CLASS}>{t('settings.ai.stops.reason')}</span>
          <UiInput
            size="sm"
            aiAssist={false}
            className="block w-full min-w-0"
            value={reason}
            maxLength={AGENT_STOP_REASON_MAX_CHARS}
            placeholder={t('settings.ai.stops.reasonHint')}
            ariaLabel={t('settings.ai.stops.reason')}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </div>
      <AppButton
        intent="destructive"
        size="sm"
        disabled={!isReady || isStopped}
        onClick={() => { setFailed(false); setConfirming(true); }}
      >
        <OctagonX className="h-3.5 w-3.5" aria-hidden="true" />
        {t('settings.ai.stops.stop')}
      </AppButton>
      <section className="space-y-2">
        <h3 className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>{t('settings.ai.stops.active')}</h3>
        {items.length === 0 ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.stops.empty')}</p> : (
          <AppTableGrid
            chrome="hero"
            size="xs"
            ariaLabel={t('settings.ai.stops.active')}
            scrollOwner="panel"
            stickyHeader={false}
            columns={columns}
            rows={items}
            getRowKey={(row) => row.id}
          />
        )}
      </section>
      {confirming ? (
        <ConfirmDialogShell
          size="sm"
          title={t('settings.ai.stops.stop')}
          icon={<OctagonX className="h-4 w-4" />}
          confirmIntent="destructive"
          confirmIcon={<OctagonX className="h-3.5 w-3.5" aria-hidden="true" />}
          cancelLabel={t('actions.cancel')}
          confirmLabel={t('settings.ai.stops.stop')}
          confirmingLabel={t('settings.ai.stops.stopping')}
          isConfirming={stop.isPending}
          error={failed ? t('settings.ai.stops.stopFailed') : null}
          onConfirm={() => {
            setFailed(false);
            stop.mutateAsync({ scope, ...(targetKey ? { targetKey } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}) })
              .then(() => { setConfirming(false); setReason(''); }, () => setFailed(true));
          }}
          onClose={() => setConfirming(false)}
        >
          <DestructiveConfirmBody question={t('settings.ai.stops.stopQuestion')} warning={t('settings.ai.stops.stopWarning')} entityName={targetName} />
        </ConfirmDialogShell>
      ) : null}
      {lifting ? (
        <ConfirmDialogShell
          size="sm"
          title={t('settings.ai.stops.lift')}
          icon={<Play className="h-4 w-4" />}
          confirmIcon={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
          iconToneClassName="text-emerald-600"
          cancelLabel={t('actions.cancel')}
          confirmLabel={t('settings.ai.stops.lift')}
          confirmingLabel={t('settings.ai.stops.lifting')}
          isConfirming={lift.isPending}
          error={failed ? t('settings.ai.stops.liftFailed') : null}
          onConfirm={() => {
            setFailed(false);
            lift.mutateAsync(lifting.id).then(() => setLifting(null), () => setFailed(true));
          }}
          onClose={() => setLifting(null)}
        >
          <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t('settings.ai.stops.liftQuestion')}</p>
          <p className="mt-1 text-sm font-semibold"><bdi>{targetOf(lifting)}</bdi></p>
        </ConfirmDialogShell>
      ) : null}
    </div>
  );
};

export const AiEmergencyStopModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { t } = useCulture();
  if (!open) return null;
  return (
    <CreateEditModalShell
      size="3xl"
      title={<SettingsDialogTitle icon={<OctagonX className="h-4 w-4 text-rose-600" />}>{t('settings.ai.stops')}</SettingsDialogTitle>}
      ariaLabel={t('settings.ai.stops')}
      subtitle={t('settings.ai.stops.hint')}
      onClose={onClose}
      footer={<SettingsDialogCancelButton onClick={onClose} label={t('actions.close')} />}
    >
      <AiEmergencyStopContent />
    </CreateEditModalShell>
  );
};
