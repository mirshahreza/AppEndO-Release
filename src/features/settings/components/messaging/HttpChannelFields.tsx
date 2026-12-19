import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  HTTP_CHANNEL_BODY_FORMATS,
  HTTP_CHANNEL_METHODS,
  HTTP_CHANNEL_PLACEHOLDERS,
  HTTP_CHANNEL_RECIPIENT_FIELDS,
} from '../../../../shared/api/contracts/messaging/constants';
import type {
  HttpChannelBodyFormat,
  HttpChannelMethod,
  HttpChannelRecipientField,
} from '../../../../shared/api/contracts/messaging/types';
import { AppButton } from '../../../../shared/ui';
import { UiInput, UiSelect, UiTextarea } from '../../../../shared/ui/HeroFieldControls';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_THREE_COL_GRID_GAP_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SettingsField,
  SettingsFormGroup,
} from '../form/SettingsFormPrimitives';
import type { ChannelDraft } from './useMessagingChannelsSection';

/** HTTP channel fields: a webhook (GET) or an API call (POST / PUT), for example an SMS service. */
export const HttpChannelFields: React.FC<{ draft: ChannelDraft; onChange: (draft: ChannelDraft) => void }> = ({ draft, onChange }) => {
  const t = useSettingsFormT();
  const update = <K extends keyof ChannelDraft>(key: K, value: ChannelDraft[K]) => onChange({ ...draft, [key]: value });
  const placeholders = [
    ...HTTP_CHANNEL_PLACEHOLDERS.map((name) => `{${name}}`),
    ...draft.secrets.filter((secret) => secret.name.trim()).map((secret) => `{secret.${secret.name.trim()}}`),
  ].join('  ');
  const hasBody = draft.method !== 'GET';

  return (
    <>
    <SettingsFormGroup title={t('settings.forms.messaging.http.groupRequest')} sectionId="messaging">
      <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
        <SettingsField label={t('settings.forms.messaging.http.recipientField')} labelInfo={t('settings.forms.messaging.http.recipientFieldHint')}>
          <UiSelect
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={draft.recipientField}
            onChange={(event) => update('recipientField', event.target.value as HttpChannelRecipientField)}
          >
            {HTTP_CHANNEL_RECIPIENT_FIELDS.map((field) => (
              <option key={field} value={field}>{t(`settings.forms.messaging.http.recipient.${field}`)}</option>
            ))}
          </UiSelect>
        </SettingsField>
      </div>
      <div className={SETTINGS_FORM_THREE_COL_GRID_GAP_CLASS}>
        <SettingsField label={t('settings.forms.messaging.http.method')}>
          <UiSelect
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={draft.method}
            onChange={(event) => {
              const method = event.target.value as HttpChannelMethod;
              onChange({ ...draft, method, bodyFormat: method === 'GET' ? 'none' : draft.bodyFormat === 'none' ? 'json' : draft.bodyFormat });
            }}
          >
            {HTTP_CHANNEL_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
          </UiSelect>
        </SettingsField>
        {hasBody ? (
          <SettingsField label={t('settings.forms.messaging.http.bodyFormat')}>
            <UiSelect
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              value={draft.bodyFormat}
              onChange={(event) => update('bodyFormat', event.target.value as HttpChannelBodyFormat)}
            >
              {HTTP_CHANNEL_BODY_FORMATS.map((format) => (
                <option key={format} value={format}>{t(`settings.forms.messaging.http.bodyFormats.${format}`)}</option>
              ))}
            </UiSelect>
          </SettingsField>
        ) : <span />}
        <SettingsField label={t('settings.forms.messaging.http.timeout')}>
          <UiInput
            size="sm"
            type="number"
            className={SETTINGS_CONTROL_CLASS}
            value={String(draft.timeoutMs)}
            onChange={(event) => update('timeoutMs', Number(event.target.value) || 0)}
          />
        </SettingsField>
      </div>
      <SettingsField label={t('settings.forms.messaging.http.url')} hint={t('settings.forms.messaging.http.placeholders', { list: placeholders })} labelBand={false}>
        <UiInput size="sm" dir="ltr" className={SETTINGS_CONTROL_CLASS} value={draft.urlTemplate} onChange={(event) => update('urlTemplate', event.target.value)} />
      </SettingsField>
      {hasBody && draft.bodyFormat !== 'none' ? (
        <SettingsField
          label={t('settings.forms.messaging.http.body')}
          hint={draft.bodyFormat === 'json' ? t('settings.forms.messaging.http.bodyJsonHint') : t('settings.forms.messaging.http.bodyFormHint')}
          labelBand={false}
        >
          <UiTextarea size="sm" dir="ltr" rows={5} className={SETTINGS_CONTROL_CLASS} value={draft.bodyTemplate} onChange={(event) => update('bodyTemplate', event.target.value)} />
        </SettingsField>
      ) : null}
    </SettingsFormGroup>

    <SettingsFormGroup title={t('settings.forms.messaging.http.headers')} sectionId="messaging" divided>
      {draft.headers.map((header, index) => (
        <div key={index} className="flex items-center gap-2">
          <UiInput
            size="sm"
            dir="ltr"
            className="w-48"
            aria-label={t('settings.forms.messaging.http.headerName')}
            placeholder={t('settings.forms.messaging.http.headerName')}
            value={header.name}
            onChange={(event) => update('headers', draft.headers.map((item, i) => (i === index ? { ...item, name: event.target.value } : item)))}
          />
          <UiInput
            size="sm"
            dir="ltr"
            className="flex-1"
            aria-label={t('settings.forms.messaging.http.headerValue')}
            placeholder={t('settings.forms.messaging.http.headerValue')}
            value={header.valueTemplate}
            onChange={(event) => update('headers', draft.headers.map((item, i) => (i === index ? { ...item, valueTemplate: event.target.value } : item)))}
          />
          <AppButton
            size="icon-sm"
            className="text-rose-600 hover:bg-rose-50"
            aria-label={t('settings.forms.messaging.http.remove')}
            onClick={() => update('headers', draft.headers.filter((_, i) => i !== index))}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </AppButton>
        </div>
      ))}
      <AppButton intent="secondary" size="sm" onClick={() => update('headers', [...draft.headers, { name: '', valueTemplate: '' }])}>
        <Plus className="h-3.5 w-3.5" />
        {t('settings.forms.messaging.http.addHeader')}
      </AppButton>
    </SettingsFormGroup>

    <SettingsFormGroup
      title={t('settings.forms.messaging.http.secrets')}
      sectionId="messaging"
      divided
      titleInfo={t('settings.forms.messaging.http.secretsHint')}
    >
      {draft.secrets.map((secret, index) => (
        <div key={index} className="flex items-center gap-2">
          <UiInput
            size="sm"
            dir="ltr"
            className="w-48"
            aria-label={t('settings.forms.messaging.http.secretName')}
            placeholder={t('settings.forms.messaging.http.secretName')}
            value={secret.name}
            onChange={(event) => update('secrets', draft.secrets.map((item, i) => (i === index ? { ...item, name: event.target.value, hasValue: false } : item)))}
          />
          <UiInput
            size="sm"
            type="password"
            dir="ltr"
            className="flex-1"
            aria-label={t('settings.forms.messaging.http.secretValue')}
            placeholder={secret.hasValue ? t('settings.forms.messaging.http.secretKeep') : t('settings.forms.messaging.http.secretValue')}
            value={secret.value}
            onChange={(event) => update('secrets', draft.secrets.map((item, i) => (i === index ? { ...item, value: event.target.value } : item)))}
          />
          <AppButton
            size="icon-sm"
            className="text-rose-600 hover:bg-rose-50"
            aria-label={t('settings.forms.messaging.http.remove')}
            onClick={() => update('secrets', draft.secrets.filter((_, i) => i !== index))}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </AppButton>
        </div>
      ))}
      <AppButton intent="secondary" size="sm" onClick={() => update('secrets', [...draft.secrets, { name: '', value: '', hasValue: false }])}>
        <Plus className="h-3.5 w-3.5" />
        {t('settings.forms.messaging.http.addSecret')}
      </AppButton>
    </SettingsFormGroup>

    <SettingsFormGroup
      title={t('settings.forms.messaging.http.success')}
      sectionId="messaging"
      divided
      titleInfo={t('settings.forms.messaging.http.successHint')}
    >
      <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
        <SettingsField label={t('settings.forms.messaging.http.successPath')}>
          <UiInput
            size="sm"
            dir="ltr"
            className={SETTINGS_CONTROL_CLASS}
            placeholder="return.status"
            value={draft.success.jsonPath}
            onChange={(event) => update('success', { ...draft.success, jsonPath: event.target.value })}
          />
        </SettingsField>
        <SettingsField label={t('settings.forms.messaging.http.successEquals')}>
          <UiInput
            size="sm"
            dir="ltr"
            className={SETTINGS_CONTROL_CLASS}
            placeholder="200"
            disabled={!draft.success.jsonPath.trim()}
            value={draft.success.equals}
            onChange={(event) => update('success', { ...draft.success, equals: event.target.value })}
          />
        </SettingsField>
      </div>
    </SettingsFormGroup>
    </>
  );
};
