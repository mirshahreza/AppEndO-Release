import React from 'react';
import { Info, Plus, Route, Save, Trash2 } from 'lucide-react';
import { AppButton, CreateEditModalShell, FormSection } from '../../../../shared/ui';
import { UiInput, UiSelect } from '../../../../shared/ui/HeroFieldControls';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsField,
} from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogNotLoaded,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  rowActionLabel,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';
import type { MessagingChannelsSectionModel } from './useMessagingChannelsSection';

/** SMS routing rules: the default SMS channel and number-prefix routes to other HTTP channels. */
export const SmsRoutingModal: React.FC<{ page: MessagingChannelsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  if (!page.smsOpen) return null;
  const draft = page.smsDraft;
  const isSaving = page.isSavingDefaults;
  const title = t('settings.forms.messaging.sms.rulesTitle');
  const channels = page.smsCapableChannels;
  const channelOptions = channels.map((channel) => (
    <option key={channel.key} value={channel.key}>{channel.name}</option>
  ));

  return (
    <CreateEditModalShell
      size="2xl"
      shellClassName="flex min-h-0 flex-col overflow-hidden"
      title={<SettingsDialogTitle icon={<Route className="h-4 w-4 text-cyan-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, page.closeSms)}
      onBackdropClick={isSaving ? undefined : page.closeSms}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={page.closeSms} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={() => { void page.saveSms(); }}
            isBusy={isSaving}
            // Before the saved routes arrive the form is empty; saving it would clear them.
            disabled={!page.settings}
            icon={<Save className="h-3.5 w-3.5" aria-hidden />}
            label={t('actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        {page.settings ? <SettingsDialogError message={page.smsError} /> : <SettingsDialogNotLoaded />}
        {page.settings && channels.length === 0 ? (
          <p className="flex items-start gap-1.5 text-xs text-amber-700">
            <Info className="h-4 w-4 shrink-0" aria-hidden />
            {t('settings.forms.messaging.sms.noChannels')}
          </p>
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

        <FormSection
          title={t('settings.forms.messaging.sms.prefixRoutes')}
          divided
          hint={t('settings.forms.messaging.sms.prefixRoutesHint')}
        >
          {draft.prefixRoutes.map((route, index) => (
            <div key={index} className="flex items-center gap-2">
              <UiInput
                size="sm"
                dir="ltr"
                className="w-2/5 sm:w-36"
                ariaLabel={t('settings.forms.messaging.sms.prefix')}
                placeholder={t('settings.forms.messaging.sms.prefixPlaceholder')}
                value={route.prefix}
                onChange={(event) => page.setSmsDraft({
                  ...draft,
                  prefixRoutes: draft.prefixRoutes.map((item, i) => (i === index ? { ...item, prefix: event.target.value } : item)),
                })}
              />
              <UiSelect
                size="sm"
                className="min-w-0 flex-1"
                ariaLabel={t('settings.forms.messaging.sms.routeChannel')}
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
                aria-label={rowActionLabel(t('settings.forms.messaging.sms.removePrefix'), route.prefix)}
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
        </FormSection>
      </div>
    </CreateEditModalShell>
  );
};
