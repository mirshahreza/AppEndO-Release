import React from 'react';
import { Plus, Save, Trash2, X } from 'lucide-react';
import { AppButton, CreateEditModalShell } from '../../../../shared/ui';
import { UiInput, UiSelect } from '../../../../shared/ui/HeroFieldControls';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsField,
  SettingsFormGroup,
} from '../form/SettingsFormPrimitives';
import type { MessagingChannelsSectionModel } from './useMessagingChannelsSection';

/** SMS routing rules: the default SMS channel and number-prefix routes to other HTTP channels. */
export const SmsRoutingModal: React.FC<{ page: MessagingChannelsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  if (!page.smsOpen) return null;
  const draft = page.smsDraft;
  const channels = page.smsCapableChannels;
  const channelOptions = channels.map((channel) => (
    <option key={channel.key} value={channel.key}>{channel.name}</option>
  ));

  return (
    <CreateEditModalShell
      size="2xl"
      shellClassName="flex min-h-0 flex-col overflow-hidden"
      title={t('settings.forms.messaging.sms.rulesTitle')}
      onClose={page.closeSms}
      onBackdropClick={page.closeSms}
      footer={(
        <div className="flex justify-end gap-2">
          <AppButton intent="cancel" onClick={page.closeSms} disabled={page.isSavingDefaults}>
            <X className="h-3.5 w-3.5" />
            {t('settings.forms.messaging.cancel')}
          </AppButton>
          <AppButton intent="primary" onClick={() => { void page.saveSms(); }} disabled={page.isSavingDefaults}>
            <Save className="h-3.5 w-3.5" />
            {t('settings.forms.messaging.save')}
          </AppButton>
        </div>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        {page.smsError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{page.smsError}</div>
        ) : null}
        {channels.length === 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {t('settings.forms.messaging.sms.noChannels')}
          </div>
        ) : null}

        <SettingsField label={t('settings.forms.messaging.sms.defaultChannel')} labelInfo={t('settings.forms.messaging.sms.defaultChannelHint')}>
          <UiSelect
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={draft.channelKey}
            onChange={(event) => page.setSmsDraft({ ...draft, channelKey: event.target.value })}
          >
            <option value="">{t('settings.forms.messaging.sms.none')}</option>
            {channelOptions}
          </UiSelect>
        </SettingsField>

        <SettingsFormGroup
          title={t('settings.forms.messaging.sms.prefixRoutes')}
          sectionId="messaging"
          divided
          titleInfo={t('settings.forms.messaging.sms.prefixRoutesHint')}
        >
          {draft.prefixRoutes.map((route, index) => (
            <div key={index} className="flex items-center gap-2">
              <UiInput
                size="sm"
                dir="ltr"
                className="w-36"
                aria-label={t('settings.forms.messaging.sms.prefix')}
                placeholder={t('settings.forms.messaging.sms.prefixPlaceholder')}
                value={route.prefix}
                onChange={(event) => page.setSmsDraft({
                  ...draft,
                  prefixRoutes: draft.prefixRoutes.map((item, i) => (i === index ? { ...item, prefix: event.target.value } : item)),
                })}
              />
              <UiSelect
                size="sm"
                className="flex-1"
                aria-label={t('settings.forms.messaging.sms.routeChannel')}
                value={route.channelKey}
                onChange={(event) => page.setSmsDraft({
                  ...draft,
                  prefixRoutes: draft.prefixRoutes.map((item, i) => (i === index ? { ...item, channelKey: event.target.value } : item)),
                })}
              >
                <option value="">{t('settings.forms.messaging.sms.pickChannel')}</option>
                {channelOptions}
              </UiSelect>
              <AppButton
                size="icon-sm"
                className="text-rose-600 hover:bg-rose-50"
                aria-label={t('settings.forms.messaging.http.remove')}
                onClick={() => page.setSmsDraft({ ...draft, prefixRoutes: draft.prefixRoutes.filter((_, i) => i !== index) })}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </AppButton>
            </div>
          ))}
          <AppButton
            intent="secondary"
            size="sm"
            disabled={channels.length === 0}
            onClick={() => page.setSmsDraft({ ...draft, prefixRoutes: [...draft.prefixRoutes, { prefix: '', channelKey: '' }] })}
          >
            <Plus className="h-3.5 w-3.5" />
            {t('settings.forms.messaging.sms.addPrefix')}
          </AppButton>
        </SettingsFormGroup>
      </div>
    </CreateEditModalShell>
  );
};
