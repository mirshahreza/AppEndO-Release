import React, { useMemo } from 'react';
import { DisplayDate } from '../../../../core/culture/displayDate';
import { Check, Pencil, PlugZap, Plus, Route, Star, Trash2, X } from 'lucide-react';
import { formatQueryError } from '../../../../shared/api/client';
import type { MessagingChannelKind, MessagingChannelView } from '../../../../shared/api/contracts/messaging/types';
import type { AppTableGridColumnDef } from '../../../../shared/lib/appTableGridQuery';
import {
  AppButton,
  AppTableGrid,
  AppToast,
  QueryErrorPanel,
} from '../../../../shared/ui';
import { cn } from '../../../../lib/utils';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { getSettingsTypography } from '../../settingsSectionTypography';
import { CHANNEL_KIND_ICONS, ChannelEditorDialog } from './ChannelEditorDialog';
import { ChannelDeleteModal } from './ChannelDeleteModal';
import { MessagingTestModal } from './MessagingTestModal';
import { SmsRoutingModal } from './SmsRoutingModal';
import { canBeDefault, type AddableChannelKind, type MessagingChannelsSectionModel } from './useMessagingChannelsSection';

type Props = {
  page: MessagingChannelsSectionModel;
};

const typo = getSettingsTypography('messaging');

type SettingsT = ReturnType<typeof useSettingsFormT>;

const KIND_ORDER: readonly MessagingChannelKind[] = ['IN_APP', 'EMAIL', 'PUSH', 'HTTP'];
const KIND_ICON_CLASS: Record<MessagingChannelKind, string> = {
  IN_APP: 'text-cyan-600',
  EMAIL: 'text-rose-600',
  PUSH: 'text-violet-600',
  HTTP: 'text-emerald-600',
};
const kindSlug = (kind: MessagingChannelKind): string => (kind === 'IN_APP' ? 'inApp' : kind.toLowerCase());

const hostOf = (urlTemplate: string): string => {
  const match = /^https?:\/\/([^/?#]+)/i.exec(urlTemplate.trim());
  return match ? match[1] : urlTemplate;
};

/** Second line of a channel row: what the channel is set up with. */
const detailOf = (t: SettingsT, row: MessagingChannelView): React.ReactNode => {
  switch (row.kind) {
    case 'IN_APP':
      return <span>{t('settings.forms.messaging.kinds.inApp.detail')}</span>;
    case 'EMAIL':
      return row.smtpConfigured
        ? <span className="text-emerald-700">{t('settings.forms.messaging.email.smtpReady')}</span>
        : <span className="text-amber-700">{t('settings.forms.messaging.email.smtpMissing')}</span>;
    case 'PUSH':
      return row.credential.configured
        ? <span className="font-mono" dir="ltr">{row.credential.projectId} · {row.topicNamespace}</span>
        : <span className="text-amber-700">{t('settings.forms.messaging.push.credentialMissing')}</span>;
    case 'HTTP':
      return (
        <span className="font-mono" dir="ltr">
          {row.method} {hostOf(row.urlTemplate)}
          <span className="ms-1 font-sans text-slate-400">· {t(`settings.forms.messaging.http.recipient.${row.recipientField}`)}</span>
        </span>
      );
  }
};

export const MessagingChannelsSection: React.FC<Props> = ({ page }) => {
  const t = useSettingsFormT();
  const loadError = page.settingsQuery.isError ? page.settingsQuery.error : null;

  const columns = useMemo((): AppTableGridColumnDef<MessagingChannelView>[] => [
    {
      id: 'name',
      label: t('settings.forms.messaging.channel.columns.name'),
      card: { role: 'title' },
      renderCell: (row) => (
        <div className="flex min-w-0 flex-col gap-[2px]">
          <p className={cn('flex items-center gap-1.5 truncate', typo.gridPrimary)}>
            <span className="truncate">{row.name}</span>
            {page.isDefault(row) ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-[1px] text-[10px] font-semibold text-amber-700">
                <Star className="h-2.5 w-2.5" aria-hidden />
                {row.kind === 'HTTP' ? t('settings.forms.messaging.channel.smsDefault') : t('settings.forms.messaging.channel.default')}
              </span>
            ) : null}
          </p>
          <p className="truncate text-[11px] text-slate-500">{detailOf(t, row)}</p>
        </div>
      ),
      sort: false,
      filter: false,
    },
    {
      id: 'enabled',
      label: t('settings.forms.messaging.channel.columns.enabled'),
      width: 90,
      renderCell: (row) => (
        row.enabled
          ? <Check className="h-4 w-4 text-emerald-700" aria-label={t('settings.ui.enabled')} />
          : <X className="h-4 w-4 text-rose-700" aria-label={t('settings.ui.disabled')} />
      ),
      sort: false,
      filter: false,
    },
    {
      id: 'lastTest',
      label: t('settings.forms.messaging.channel.columns.lastTest'),
      renderCell: (row) => (
        row.lastTest ? (
          <span className={cn('text-xs font-medium', row.lastTest.ok ? 'text-emerald-700' : 'text-rose-700')}>
            {row.lastTest.ok ? t('settings.forms.messaging.test.ok') : t('settings.forms.messaging.test.notOk')}
            {row.lastTest.status ? ` · ${row.lastTest.status}` : ''}
            <span className="ms-1 text-slate-400"><DisplayDate value={row.lastTest.at} withTime /></span>
          </span>
        ) : <span className="text-xs text-slate-400">{t('settings.forms.messaging.channel.neverTested')}</span>
      ),
      sort: false,
      filter: false,
    },
    {
      id: 'actions',
      label: '',
      width: 150,
      headerClassName: 'text-end',
      cellClassName: 'text-end',
      card: { role: 'actions' },
      renderCell: (row) => (
        <div className="flex items-center justify-end gap-[7px]">
          {canBeDefault(row) && !page.isDefault(row) ? (
            <AppButton
              size="icon-sm"
              className="text-amber-600 hover:bg-amber-50"
              aria-label={t(row.kind === 'HTTP' ? 'settings.forms.messaging.channel.setSmsDefaultNamed' : 'settings.forms.messaging.channel.setDefaultNamed', { name: row.name })}
              title={t(row.kind === 'HTTP' ? 'settings.forms.messaging.channel.setSmsDefault' : 'settings.forms.messaging.channel.setDefault')}
              disabled={page.isSavingDefaults}
              onClick={() => { void page.setAsDefault(row); }}
            >
              <Star className="h-3.5 w-3.5" />
            </AppButton>
          ) : null}
          {page.canTest(row) ? (
            <AppButton
              size="icon-sm"
              className="text-cyan-600 hover:bg-cyan-50"
              aria-label={t('settings.forms.messaging.test.openNamed', { name: row.name })}
              onClick={() => page.openTest(row)}
            >
              <PlugZap className="h-3.5 w-3.5" />
            </AppButton>
          ) : null}
          <AppButton
            size="icon-sm"
            className="text-indigo-600 hover:bg-indigo-50"
            aria-label={t('settings.forms.messaging.channel.editNamed', { name: row.name })}
            onClick={() => page.openEdit(row)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </AppButton>
          {row.kind !== 'IN_APP' ? (
            <AppButton
              size="icon-sm"
              className="text-rose-600 hover:bg-rose-50"
              aria-label={t('settings.forms.messaging.channel.deleteNamed', { name: row.name })}
              onClick={() => page.setDeleteTarget(row)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </AppButton>
          ) : null}
        </div>
      ),
      sort: false,
      filter: false,
    },
  ], [page, t]);

  if (page.settingsQuery.isLoading) {
    return (
      <div className={cn('flex h-40 items-center justify-center', typo.loadingText)}>
        {t('settings.forms.messaging.loading')}
      </div>
    );
  }

  if (loadError || !page.settings) {
    return (
      <QueryErrorPanel
        message={t('settings.forms.messaging.loadError')}
        detail={formatQueryError(loadError, t('settings.forms.messaging.loadError'))}
        onRetry={() => { void page.settingsQuery.refetch(); }}
      />
    );
  }

  return (
    <div className="flex h-full w-full min-h-0 flex-col gap-4 overflow-auto bg-slate-50 px-5 py-4 font-sans">
      <div className="flex items-end justify-between gap-3">
        <p className={cn(typo.gridSecondary, 'min-w-0')}>{t('settings.forms.messaging.channel.intro')}</p>
        <AppButton intent="create" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => page.openAdd()}>
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {t('settings.forms.messaging.channel.add')}
        </AppButton>
      </div>

      {KIND_ORDER.map((kind) => {
        const Icon = CHANNEL_KIND_ICONS[kind];
        const rows = page.channelsOfKind(kind);
        const slug = kindSlug(kind);
        return (
          <section key={kind} className="flex flex-col">
            <div className="mb-2 flex items-end justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', KIND_ICON_CLASS[kind])} aria-hidden />
                <div className="min-w-0">
                  <h2 className={typo.gridPrimary}>{t(`settings.forms.messaging.kinds.${slug}.title`)}</h2>
                  <p className={cn(typo.gridSecondary, 'mt-0.5')}>{t(`settings.forms.messaging.kinds.${slug}.description`)}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {kind === 'HTTP' ? (
                  <AppButton intent="secondary" size="sm" className="whitespace-nowrap" onClick={page.openSms}>
                    <Route className="h-3.5 w-3.5" />
                    {t('settings.forms.messaging.sms.rulesTitle')}
                  </AppButton>
                ) : null}
                {kind !== 'IN_APP' ? (
                  <AppButton intent="create" size="sm" className="whitespace-nowrap" onClick={() => page.openAdd(kind as AddableChannelKind)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    {t(`settings.forms.messaging.kinds.${slug}.add`)}
                  </AppButton>
                ) : null}
              </div>
            </div>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <AppTableGrid
                presentation="auto"
                size="sm"
                columns={columns}
                rows={rows}
                getRowKey={(row) => `${row.kind}:${row.key}`}
                compact={{ tablet: { cardsPerRow: 2 } }}
                isEmpty={rows.length === 0}
                emptyMessage={t(`settings.forms.messaging.kinds.${slug}.empty`)}
              />
            </div>
          </section>
        );
      })}

      <ChannelEditorDialog page={page} />
      <SmsRoutingModal page={page} />
      <ChannelDeleteModal page={page} />
      <MessagingTestModal page={page} />

      {page.toast ? <AppToast type={page.toast.type} text={page.toast.text} /> : null}
    </div>
  );
};
