import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppButton, UiCheckbox, UiSwitch } from '../../../shared/ui';
import { ShellResponsiveDrawer } from '../../../shared/ui/shell-foundation/ShellResponsiveDrawer';
import { ALL_NOTIFICATIONS_EVENT_TYPE } from '../../../shared/api/contracts/messaging/constants';
import { useCulture, useCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { notificationPreferencesApi } from '../api/notificationPreferencesApi';

const QUERY_KEY = ['my-notification-preferences'];

/** One switch for every notification, of the platform and of any package: also send it by email. Saved at once. */
export const NotificationEmailDrawer: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const t = useCultureT();
  const { direction } = useCulture();
  const queryClient = useQueryClient();
  const [digestDraft, setDigestDraft] = useState(false);
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: notificationPreferencesApi.list, enabled: open });
  const saved = query.data?.preferences.find((item) => item.eventType === ALL_NOTIFICATIONS_EVENT_TYPE);
  const save = useMutation({
    mutationFn: async (next: { on: boolean; digest: boolean }) => {
      if (next.on) await notificationPreferencesApi.upsert(ALL_NOTIFICATIONS_EVENT_TYPE, 'EMAIL', next.digest);
      else await notificationPreferencesApi.remove(ALL_NOTIFICATIONS_EVENT_TYPE);
      setDigestDraft(next.digest);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });

  const shown = save.isPending ? save.variables : { on: saved?.channel === 'EMAIL', digest: saved?.digest ?? digestDraft };
  const email = query.data?.email;
  const blockedKey = !email ? null
    : !email.canSend ? 'shell.inbox.emailCopy.notSetUp'
      : !email.address ? 'shell.inbox.emailCopy.noAddress' : null;
  const title = t('shell.inbox.emailCopy.title');

  return (
    <ShellResponsiveDrawer
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      side={direction === 'rtl' ? 'start' : 'end'}
      title={title}
      ariaLabel={title}
      closeLabel={t('actions.close')}
      className="w-[min(24rem,92vw)]"
    >
      <div className={cn('flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-3 text-sm', TEXT_DEFAULT_CLASS)}>
        {query.isError ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="m-0 text-xs text-rose-600">{t('shell.inbox.emailCopy.loadFailed')}</p>
            <AppButton size="sm" intent="utility" disabled={query.isFetching} onClick={() => void query.refetch()}>
              <RefreshCw className={cn('h-3.5 w-3.5', query.isFetching && 'animate-spin')} aria-hidden />
              {t('errors.retry')}
            </AppButton>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="m-0 font-semibold">{t('shell.inbox.emailCopy.switch')}</p>
                <p className={cn('m-0 mt-1 text-xs', TEXT_MUTED_CLASS)}>{t('shell.inbox.emailCopy.hint')}</p>
              </div>
              <UiSwitch
                className="shrink-0"
                aria-label={t('shell.inbox.emailCopy.switch')}
                isSelected={shown.on}
                // Switching off stays possible when email no longer works.
                isDisabled={!email || save.isPending || (blockedKey !== null && !shown.on)}
                onChange={(on) => save.mutate({ on, digest: shown.digest })}
              />
            </div>
            {blockedKey ? <p className="m-0 text-xs text-amber-700">{t(blockedKey)}</p> : null}
            {email?.address ? (
              <p className={cn('m-0 text-xs', TEXT_MUTED_CLASS)}>
                {t('shell.inbox.emailCopy.address').split('{email}').flatMap((part, index) => (
                  index === 0 ? [part] : [<bdi key="email" dir="ltr">{email.address}</bdi>, part]
                ))}
              </p>
            ) : null}
            {shown.on ? (
              <label className="flex items-center gap-2 text-sm">
                <UiCheckbox
                  size="sm"
                  checked={shown.digest}
                  disabled={save.isPending}
                  onChange={(event) => save.mutate({ on: true, digest: event.target.checked })}
                />
                {t('shell.inbox.emailCopy.digest')}
              </label>
            ) : null}
            {save.isError ? <p role="alert" className="m-0 text-xs text-rose-600">{t('shell.inbox.emailCopy.saveFailed')}</p> : null}
          </>
        )}
      </div>
    </ShellResponsiveDrawer>
  );
};
