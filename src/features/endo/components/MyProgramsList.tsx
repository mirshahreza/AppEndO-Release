import React, { useState } from 'react';
import { DisplayDate } from '../../../core/culture/displayDate';
import { Ban, KeyRound, Plus } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import {
  MCP_CLIENT_ACCESS,
  MCP_CLIENT_DEFAULT_DAYS,
  MCP_CLIENT_NAME_MAX,
  type McpClientAccess,
  type MyMcpClient,
} from '../../../shared/api/contracts/ai/mcpClient';
import {
  useCreateMyMcpClientMutation,
  useMyMcpClientsQuery,
  useRevokeMyMcpClientMutation,
} from '../../../shared/api/queries/mcpClients';
import {
  AppButton,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  QueryErrorPanel,
  UiInput,
  UiSelect,
} from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { UiSnippet } from '../../../shared/ui/UiSnippet';

/**
 * #203 — outside programs that work as the signed-in user over MCP: connect one, which shows its
 * key once, and end one.
 */

const STATUS_CLASS: Record<MyMcpClient['status'], string> = {
  active: 'text-emerald-700',
  expired: 'text-amber-700',
  revoked: 'text-rose-600',
};
const DAY_CHOICES = [30, MCP_CLIENT_DEFAULT_DAYS, 365] as const;
const FIELD_LABEL_CLASS = cn('mb-1 block text-xs font-semibold', TEXT_SECONDARY_CLASS);

const NewKey: React.FC<{ secret: string; onDone: () => void }> = ({ secret, onDone }) => {
  const t = useCultureT();
  return (
    <div className={cn('flex flex-col gap-2 rounded border p-3', BORDER_DEFAULT_CLASS)} role="status">
      <p className="text-xs font-semibold text-amber-700">{t('endo.programs.keyOnce')}</p>
      <UiSnippet code={secret} className="w-full" />
      <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('endo.programs.address')}</p>
      <UiSnippet code={`${window.location.origin}/api/mcp`} className="w-full" />
      <AppButton intent="secondary" size="sm" className="self-start" onClick={onDone}>{t('endo.programs.keyKept')}</AppButton>
    </div>
  );
};

const ConnectForm: React.FC<{ onMade: (secret: string) => void }> = ({ onMade }) => {
  const t = useCultureT();
  const create = useCreateMyMcpClientMutation();
  const [name, setName] = useState('');
  const [access, setAccess] = useState<McpClientAccess>('read');
  const [days, setDays] = useState<number>(MCP_CLIENT_DEFAULT_DAYS);
  const [failed, setFailed] = useState(false);

  const connect = async () => {
    setFailed(false);
    try {
      const { key } = await create.mutateAsync({ name: name.trim(), access, days });
      setName('');
      onMade(key);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <span className={FIELD_LABEL_CLASS}>{t('endo.programs.name')}</span>
        <UiInput
          size="sm"
          aiAssist={false}
          className="block w-full min-w-0"
          value={name}
          maxLength={MCP_CLIENT_NAME_MAX}
          placeholder={t('endo.programs.nameHint')}
          ariaLabel={t('endo.programs.name')}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div>
        <span className={FIELD_LABEL_CLASS}>{t('endo.programs.access')}</span>
        <UiSelect
          size="sm"
          className="block w-full min-w-0"
          value={access}
          ariaLabel={t('endo.programs.access')}
          onChange={(event) => setAccess(event.target.value as McpClientAccess)}
        >
          {MCP_CLIENT_ACCESS.map((item) => <option key={item} value={item}>{t(`endo.programs.access.${item}`)}</option>)}
        </UiSelect>
      </div>
      <div>
        <span className={FIELD_LABEL_CLASS}>{t('endo.programs.days')}</span>
        <UiSelect
          size="sm"
          className="block w-full min-w-0"
          value={String(days)}
          ariaLabel={t('endo.programs.days')}
          onChange={(event) => setDays(Number(event.target.value))}
        >
          {DAY_CHOICES.map((item) => <option key={item} value={String(item)}>{t('endo.programs.daysCount').replace('{days}', String(item))}</option>)}
        </UiSelect>
      </div>
      <p className={cn('text-xs sm:col-span-2', access === 'write' ? 'text-amber-700' : TEXT_MUTED_CLASS)}>{t(`endo.programs.accessHint.${access}`)}</p>
      {failed ? <p className="text-xs text-rose-600 sm:col-span-2" role="alert">{t('endo.programs.connectFailed')}</p> : null}
      <AppButton intent="create" size="sm" className="justify-self-start" disabled={!name.trim() || create.isPending} onClick={() => { void connect(); }}>
        <Plus className="h-3.5 w-3.5" aria-hidden />
        {t('endo.programs.connect')}
      </AppButton>
    </div>
  );
};

export const MyProgramsList: React.FC = () => {
  const t = useCultureT();
  const query = useMyMcpClientsQuery();
  const revoke = useRevokeMyMcpClientMutation();
  const [secret, setSecret] = useState<string | null>(null);
  const [ending, setEnding] = useState<MyMcpClient | null>(null);
  const [failed, setFailed] = useState(false);

  if (query.isLoading) return <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.grants.loading')}</p>;
  if (query.isError || !query.data) {
    return <QueryErrorPanel message={t('endo.grants.loadFailed')} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />;
  }
  const { items, mayConnect } = query.data;

  return (
    <div className="flex flex-col gap-3">
      <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('endo.programs.hint')}</p>
      {secret ? <NewKey secret={secret} onDone={() => setSecret(null)} /> : null}
      {!mayConnect ? <p className="text-xs text-amber-700">{t('endo.programs.closed')}</p> : secret ? null : <ConnectForm onMade={setSecret} />}
      {items.length === 0 ? (
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.programs.empty')}</p>
      ) : (
        <ul className={cn('flex flex-col divide-y rounded border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS)}>
          {items.map((item) => (
            <li key={item.id} className="flex items-start gap-2 px-3 py-2" data-testid="my-program-row">
              <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />
              <div className={cn('min-w-0 flex-1 text-xs', TEXT_STRONG_CLASS)}>
                <p className="break-words text-sm font-semibold"><bdi>{item.name}</bdi></p>
                <p className={TEXT_MUTED_CLASS}>
                  <span className={STATUS_CLASS[item.status]}>{t(`endo.grants.status.${item.status}`)}</span>
                  {' · '}{t(`endo.programs.access.${item.access}`)}
                  {' · '}{t('endo.grants.until')}{' '}<DisplayDate value={item.expiresAt} />
                  {' · '}<bdi dir="ltr">…{item.keyHint}</bdi>
                </p>
                <p className={TEXT_MUTED_CLASS}>
                  {t('endo.programs.lastUsed')}{' '}{item.lastUsedAt ? <DisplayDate value={item.lastUsedAt} /> : t('endo.programs.never')}
                </p>
              </div>
              {item.status === 'active' ? (
                <AppButton
                  intent="secondary"
                  size="icon-sm"
                  aria-label={t('endo.programs.endNamed').replace('{name}', () => item.name)}
                  title={t('endo.programs.end')}
                  disabled={revoke.isPending}
                  onClick={() => { setFailed(false); setEnding(item); }}
                >
                  <Ban className="h-3.5 w-3.5 text-rose-600" />
                </AppButton>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {ending ? (
        <ConfirmDialogShell
          size="sm"
          title={t('endo.programs.end')}
          icon={<Ban className="h-4 w-4" />}
          confirmIntent="destructive"
          cancelLabel={t('actions.cancel')}
          confirmLabel={t('endo.programs.end')}
          confirmingLabel={t('endo.grants.revoking')}
          isConfirming={revoke.isPending}
          error={failed ? t('endo.grants.changeFailed') : null}
          onConfirm={() => {
            setFailed(false);
            revoke.mutateAsync(ending.id).then(() => setEnding(null), () => setFailed(true));
          }}
          onClose={() => setEnding(null)}
        >
          <DestructiveConfirmBody question={t('endo.programs.endQuestion')} warning={t('endo.programs.endWarning')} entityName={ending.name} />
        </ConfirmDialogShell>
      ) : null}
    </div>
  );
};
