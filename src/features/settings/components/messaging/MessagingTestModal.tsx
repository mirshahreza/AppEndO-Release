import React from 'react';
import { CheckCircle2, Send, XCircle } from 'lucide-react';
import { messagingChannelKey } from '../../../../shared/api/contracts/messaging/normalizers';
import type { MessagingChannelKind } from '../../../../shared/api/contracts/messaging/types';
import { MessagingChannelTreePicker } from '../../../../shared/notifications/MessagingChannelTreePicker';
import { CreateEditModalShell } from '../../../../shared/ui';
import { UiInput, UiTextarea } from '../../../../shared/ui/HeroFieldControls';
import { BORDER_SUBTLE_CLASS, DIVIDE_SUBTLE_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../../shared/ui/neutralTones';
import { useOptionalCulture } from '../../../../core/culture/CultureContext';
import { cn } from '../../../../lib/utils';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsField,
} from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';
import type { MessagingChannelsSectionModel } from './useMessagingChannelsSection';

const kindSlug = (kind: MessagingChannelKind): string => (kind === 'IN_APP' ? 'inApp' : kind.toLowerCase());

/**
 * Sends a real test message on one or more channels, picked in the shared channel tree, and shows
 * each service's answer. Opens with the channel whose row was clicked; one target field per kind
 * of target the picked channels need.
 */
export const MessagingTestModal: React.FC<{ page: MessagingChannelsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  const locale = useOptionalCulture()?.locale;
  if (!page.testOpen) return null;
  const draft = page.testDraft;
  const outcomes = page.testOutcomes;
  const title = t('settings.forms.messaging.test.heading');

  return (
    <CreateEditModalShell
      size="2xl"
      shellClassName="flex min-h-0 flex-col overflow-hidden"
      title={<SettingsDialogTitle icon={<Send className="h-4 w-4 text-cyan-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(page.isTesting, page.closeTest)}
      onBackdropClick={page.isTesting ? undefined : page.closeTest}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={page.closeTest} disabled={page.isTesting} label={t('actions.close')} />
          <SettingsDialogSubmitButton
            onClick={() => { void page.runTest(); }}
            isBusy={page.isTesting}
            busyLabel={t('settings.forms.messaging.test.sending')}
            disabled={draft.channels.length === 0}
            icon={<Send className="h-3.5 w-3.5" aria-hidden />}
            label={t('settings.forms.messaging.test.send')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('settings.forms.messaging.test.realNote')}</p>
        <SettingsDialogError message={page.testError} />
        <SettingsField label={t('settings.forms.messaging.test.channels')} labelBand={false}>
          <MessagingChannelTreePicker
            idPrefix="messaging-test-channel"
            items={page.testableChannels.map((channel) => ({
              channel: messagingChannelKey(channel.kind, channel.key),
              kind: channel.kind,
              name: channel.name,
            }))}
            value={draft.channels}
            onChange={(channels) => page.setTestDraft({ ...draft, channels })}
            kindLabel={(kind) => t(`settings.forms.messaging.kinds.${kindSlug(kind)}.title`)}
            disabled={page.isTesting}
          />
        </SettingsField>
        {page.testTargetKinds.map((targetKind) => (
          <SettingsField key={targetKind} label={t(`settings.forms.messaging.test.target.${targetKind}`)} labelBand={false}>
            <UiInput
              size="sm"
              dir="ltr"
              className={SETTINGS_CONTROL_CLASS}
              value={draft.targets[targetKind] ?? ''}
              onChange={(event) => page.setTestDraft({ ...draft, targets: { ...draft.targets, [targetKind]: event.target.value } })}
            />
          </SettingsField>
        ))}
        <SettingsField label={t('settings.forms.messaging.test.messageTitle')} labelBand={false}>
          <UiInput size="sm" className={SETTINGS_CONTROL_CLASS} value={draft.title} onChange={(event) => page.setTestDraft({ ...draft, title: event.target.value })} />
        </SettingsField>
        <SettingsField label={t('settings.forms.messaging.test.messageBody')} labelBand={false}>
          <UiTextarea size="sm" rows={3} className={SETTINGS_CONTROL_CLASS} value={draft.body} onChange={(event) => page.setTestDraft({ ...draft, body: event.target.value })} />
        </SettingsField>

        {outcomes ? (
          <ul aria-live="polite" className={cn('divide-y border-t', BORDER_SUBTLE_CLASS, DIVIDE_SUBTLE_CLASS)}>
            {outcomes.map((outcome) => {
              const ok = outcome.result?.ok === true;
              const details = [
                t(ok ? 'settings.forms.messaging.test.ok' : 'settings.forms.messaging.test.notOk'),
                outcome.result?.status ? t('settings.forms.messaging.test.httpStatus', { status: outcome.result.status }) : null,
                outcome.result ? t('settings.forms.messaging.test.duration', { count: outcome.result.durationMs.toLocaleString(locale) }) : null,
              ].filter(Boolean).join(' · ');
              return (
                <li
                  key={outcome.channel}
                  className={cn('py-2 text-xs', TEXT_SECONDARY_CLASS)}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ok
                      ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                      : <XCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden />}
                    <bdi className={cn('font-semibold', TEXT_STRONG_CLASS)}>{outcome.name}</bdi>
                    <span className={ok ? 'text-emerald-700' : 'text-rose-700'}>{details}</span>
                  </div>
                  {outcome.error || outcome.result?.error ? <p className="mt-1 text-rose-700"><bdi>{outcome.error ?? outcome.result?.error}</bdi></p> : null}
                  {outcome.result?.responseSnippet ? (
                    <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-xs" dir="ltr">{outcome.result.responseSnippet}</pre>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
