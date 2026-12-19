import React from 'react';
import { CheckCircle2, Send, X, XCircle } from 'lucide-react';
import { messagingChannelKey } from '../../../../shared/api/contracts/messaging/normalizers';
import type { MessagingChannelKind } from '../../../../shared/api/contracts/messaging/types';
import { MessagingChannelTreePicker } from '../../../../shared/notifications/MessagingChannelTreePicker';
import { AppButton, CreateEditModalShell } from '../../../../shared/ui';
import { UiInput, UiTextarea } from '../../../../shared/ui/HeroFieldControls';
import { cn } from '../../../../lib/utils';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsField,
} from '../form/SettingsFormPrimitives';
import type { MessagingChannelsSectionModel } from './useMessagingChannelsSection';

const kindSlug = (kind: MessagingChannelKind): string => (kind === 'IN_APP' ? 'inApp' : kind.toLowerCase());

/**
 * Sends a real test message on one or more channels, picked in the shared channel tree, and shows
 * each service's answer. Opens with the channel whose row was clicked; one target field per kind
 * of target the picked channels need.
 */
export const MessagingTestModal: React.FC<{ page: MessagingChannelsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  if (!page.testOpen) return null;
  const draft = page.testDraft;
  const outcomes = page.testOutcomes;

  return (
    <CreateEditModalShell
      size="2xl"
      shellClassName="flex min-h-0 flex-col overflow-hidden"
      title={t('settings.forms.messaging.test.heading')}
      onClose={page.closeTest}
      onBackdropClick={page.closeTest}
      footer={(
        <div className="flex justify-end gap-2">
          <AppButton intent="cancel" onClick={page.closeTest} disabled={page.isTesting}>
            <X className="h-3.5 w-3.5" />
            {t('settings.forms.messaging.close')}
          </AppButton>
          <AppButton
            intent="primary"
            onClick={() => { void page.runTest(); }}
            disabled={page.isTesting || draft.channels.length === 0}
          >
            <Send className="h-3.5 w-3.5" />
            {page.isTesting ? t('settings.forms.messaging.test.sending') : t('settings.forms.messaging.test.send')}
          </AppButton>
        </div>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <p className="text-xs text-slate-600">{t('settings.forms.messaging.test.realNote')}</p>
        {page.testError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{page.testError}</div>
        ) : null}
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
          <ul className="flex flex-col gap-2">
            {outcomes.map((outcome) => {
              const ok = outcome.result?.ok === true;
              return (
                <li
                  key={outcome.channel}
                  className={cn('rounded-lg border px-3 py-2 text-xs', ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800')}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {ok
                      ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                      : <XCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden />}
                    <span>{outcome.name}</span>
                    <span className="font-normal">
                      {ok ? t('settings.forms.messaging.test.ok') : t('settings.forms.messaging.test.notOk')}
                      {outcome.result?.status ? ` · HTTP ${outcome.result.status}` : ''}
                      {outcome.result ? ` · ${outcome.result.durationMs} ms` : ''}
                    </span>
                  </div>
                  {outcome.error || outcome.result?.error ? <div className="mt-1">{outcome.error ?? outcome.result?.error}</div> : null}
                  {outcome.result?.responseSnippet ? (
                    <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-slate-700" dir="ltr">{outcome.result.responseSnippet}</pre>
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
