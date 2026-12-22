import React from 'react';
import { Bell, Globe, Loader2, Mail, Pencil, Plus, Save, Smartphone, Trash2 } from 'lucide-react';
import { DEFAULT_EMAIL_SMTP } from '../../../../shared/api/contracts/messaging/constants';
import type { MessagingChannelKind } from '../../../../shared/api/contracts/messaging/types';
import {
  AppButton,
  CreateEditModalShell,
  FeatureToggleField,
  FormSection,
  StepWizardShell,
  UiOptionCardGroup,
  type UiOptionCardIcon,
} from '../../../../shared/ui';
import { UiInput, UiTextarea } from '../../../../shared/ui/HeroFieldControls';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { SmtpEncryptionField } from '../../../../shared/ui/SmtpEncryptionField';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SettingsField,
} from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  isolateText,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';
import { HttpChannelFields } from './HttpChannelFields';
import {
  ADDABLE_CHANNEL_KINDS,
  type AddableChannelKind,
  type ChannelDraft,
  type MessagingChannelsSectionModel,
} from './useMessagingChannelsSection';

export const CHANNEL_KIND_ICONS: Record<MessagingChannelKind, UiOptionCardIcon> = {
  IN_APP: Bell,
  EMAIL: Mail,
  PUSH: Smartphone,
  HTTP: Globe,
};

const kindSlug = (kind: MessagingChannelKind): string => (kind === 'IN_APP' ? 'inApp' : kind.toLowerCase());

/** The email channel's own SMTP server. Without a host, the channel only logs emails. */
const EmailSmtpFields: React.FC<{ draft: ChannelDraft; onChange: (draft: ChannelDraft) => void }> = ({ draft, onChange }) => {
  const t = useSettingsFormT();
  const smtp = draft.smtp;
  const setSmtp = (next: Partial<ChannelDraft['smtp']>) => onChange({ ...draft, smtp: { ...smtp, ...next } });
  const keepsPassword = draft.smtpHasPassword && !draft.smtpClearPassword;

  return (
    <FormSection
      title={t('settings.forms.email.connection.title')}
      divided
      hint={t('settings.forms.email.connection.info')}
    >
      <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>{t('settings.forms.messaging.email.noHostNote')}</p>
      <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
        <SettingsField label={t('settings.forms.email.fromEmail')} htmlFor="messaging-smtp-from-email">
          <UiInput id="messaging-smtp-from-email" size="sm" dir="ltr" className={SETTINGS_CONTROL_CLASS} value={smtp.fromEmail} onChange={(event) => setSmtp({ fromEmail: event.target.value })} />
        </SettingsField>
        <SettingsField label={t('settings.forms.email.fromName')} htmlFor="messaging-smtp-from-name">
          <UiInput id="messaging-smtp-from-name" size="sm" className={SETTINGS_CONTROL_CLASS} value={smtp.fromName} onChange={(event) => setSmtp({ fromName: event.target.value })} />
        </SettingsField>
      </div>
      <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
        <SettingsField label={t('settings.forms.email.host')} htmlFor="messaging-smtp-host">
          <UiInput id="messaging-smtp-host" size="sm" dir="ltr" className={SETTINGS_CONTROL_CLASS} value={smtp.host} onChange={(event) => setSmtp({ host: event.target.value })} />
        </SettingsField>
        <SettingsField label={t('settings.forms.email.port')} htmlFor="messaging-smtp-port">
          <UiInput
            id="messaging-smtp-port"
            size="sm"
            type="number"
            dir="ltr"
            className={SETTINGS_CONTROL_CLASS}
            value={smtp.port}
            onChange={(event) => setSmtp({ port: Number(event.target.value) || DEFAULT_EMAIL_SMTP.port })}
          />
        </SettingsField>
      </div>
      <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
        <SettingsField label={t('settings.forms.email.username')} htmlFor="messaging-smtp-user">
          <UiInput id="messaging-smtp-user" size="sm" dir="ltr" className={SETTINGS_CONTROL_CLASS} value={smtp.user} onChange={(event) => setSmtp({ user: event.target.value })} />
        </SettingsField>
        <SettingsField
          label={t('settings.forms.email.password')}
          htmlFor="messaging-smtp-pass"
          hint={draft.smtpClearPassword ? t('settings.forms.messaging.email.passwordRemoved') : undefined}
        >
          <div className="flex flex-col items-start gap-1.5">
            <UiInput
              id="messaging-smtp-pass"
              size="sm"
              type="password"
              dir="ltr"
              className={SETTINGS_CONTROL_CLASS}
              value={draft.smtpPass}
              placeholder={keepsPassword ? t('settings.forms.email.keepSecret') : undefined}
              onChange={(event) => onChange({ ...draft, smtpPass: event.target.value, smtpClearPassword: false })}
            />
            {keepsPassword ? (
              <AppButton intent="destructive-soft" size="sm" className="whitespace-nowrap" onClick={() => onChange({ ...draft, smtpPass: '', smtpClearPassword: true })}>
                <Trash2 className="h-3.5 w-3.5" />
                {t('settings.forms.messaging.email.removePassword')}
              </AppButton>
            ) : null}
          </div>
        </SettingsField>
      </div>
      <SettingsField label={t('settings.forms.email.encryption.label')} labelBand={false}>
        <SmtpEncryptionField
          showLabel={false}
          value={smtp.secure}
          onChange={({ secure, port }) => setSmtp({ secure, port })}
          accentClassName="border-indigo-300 bg-indigo-50/50"
          accentIconClassName="text-indigo-700"
        />
      </SettingsField>
    </FormSection>
  );
};

/** Name, on/off and the fields of the channel's kind. */
const ChannelDetailsFields: React.FC<{ page: MessagingChannelsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  const editor = page.editor;
  if (!editor) return null;
  const draft = editor.draft;
  const credential = page.editingChannel?.kind === 'PUSH' ? page.editingChannel.credential : null;

  return (
    <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
      <SettingsDialogError message={editor.error} />

      <FeatureToggleField
        id="messaging-channel-enabled"
        checked={draft.enabled}
        onChange={(checked) => page.setDraft({ ...draft, enabled: checked })}
        title={t('settings.forms.messaging.channel.enabled')}
        description={t('settings.forms.messaging.channel.enabledHint')}
      />

      <SettingsField label={t('settings.forms.messaging.channel.name')} labelInfo={t('settings.forms.messaging.channel.nameHint')}>
        <UiInput size="sm" className={SETTINGS_CONTROL_CLASS} value={draft.name} onChange={(event) => page.setDraft({ ...draft, name: event.target.value })} />
      </SettingsField>

      {draft.kind === 'EMAIL' ? <EmailSmtpFields draft={draft} onChange={page.setDraft} /> : null}

      {draft.kind === 'PUSH' ? (
        <FormSection title={t('settings.forms.messaging.push.groupFirebase')} divided>
          {credential?.configured ? (
            <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>
              {t('settings.forms.messaging.push.savedCredential', {
                project: isolateText(credential.projectId ?? ''),
                email: isolateText(credential.clientEmail ?? ''),
              })}
            </p>
          ) : null}
          <SettingsField
            label={t('settings.forms.messaging.push.serviceAccount')}
            hint={credential?.configured ? t('settings.forms.messaging.push.serviceAccountKeepHint') : t('settings.forms.messaging.push.serviceAccountHint')}
            labelBand={false}
          >
            <UiTextarea
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              rows={8}
              dir="ltr"
              value={draft.serviceAccountJson}
              placeholder={'{ "type": "service_account", "project_id": "…", … }'}
              onChange={(event) => page.setDraft({ ...draft, serviceAccountJson: event.target.value })}
            />
          </SettingsField>
          <SettingsField label={t('settings.forms.messaging.push.topicNamespace')} hint={t('settings.forms.messaging.push.topicNamespaceHint')} labelBand={false}>
            <UiInput
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              dir="ltr"
              value={draft.topicNamespace}
              onChange={(event) => page.setDraft({ ...draft, topicNamespace: event.target.value })}
            />
          </SettingsField>
        </FormSection>
      ) : null}

      {draft.kind === 'HTTP' ? <HttpChannelFields draft={draft} onChange={page.setDraft} /> : null}
    </div>
  );
};

/** Add wizard (kind → details) and edit dialog (details) of a messaging channel. */
export const ChannelEditorDialog: React.FC<{ page: MessagingChannelsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  const editor = page.editor;
  if (!editor) return null;
  const kindLabel = t(`settings.forms.messaging.kinds.${kindSlug(editor.draft.kind)}.title`);

  const isSaving = page.isSavingChannel;

  if (editor.mode === 'edit') {
    const title = t('settings.forms.messaging.channel.editTitle', { name: isolateText(editor.draft.name), kind: kindLabel });
    return (
      <CreateEditModalShell
        size={editor.draft.kind === 'HTTP' || editor.draft.kind === 'EMAIL' ? '3xl' : '2xl'}
        shellClassName="flex min-h-0 flex-col overflow-hidden"
        title={<SettingsDialogTitle icon={<Pencil className="h-4 w-4 text-cyan-600" />}>{title}</SettingsDialogTitle>}
        ariaLabel={title}
        {...settingsDialogCloseProps(isSaving, page.closeEditor)}
        onBackdropClick={isSaving ? undefined : page.closeEditor}
        footer={(
          <>
            <SettingsDialogCancelButton onClick={page.closeEditor} disabled={isSaving} />
            <SettingsDialogSubmitButton
              onClick={() => { void page.saveEditor(); }}
              isBusy={isSaving}
              icon={<Save className="h-3.5 w-3.5" aria-hidden />}
              label={t('actions.save')}
            />
          </>
        )}
      >
        <ChannelDetailsFields page={page} />
      </CreateEditModalShell>
    );
  }

  const kindOptions = ADDABLE_CHANNEL_KINDS.map((kind) => ({
    value: kind,
    title: t(`settings.forms.messaging.kinds.${kindSlug(kind)}.title`),
    description: t(`settings.forms.messaging.kinds.${kindSlug(kind)}.description`),
    icon: CHANNEL_KIND_ICONS[kind],
  }));

  return (
    <StepWizardShell
      size={editor.draft.kind === 'HTTP' && editor.step === 1 ? '4xl' : '3xl'}
      title={t('settings.forms.messaging.channel.addTitle')}
      titleIcon={Plus}
      steps={[
        { title: t('settings.forms.messaging.channel.stepKind'), description: t('settings.forms.messaging.channel.stepKindHint') },
        { title: t('settings.forms.messaging.channel.stepDetails'), description: t('settings.forms.messaging.channel.stepDetailsHint', { kind: kindLabel }) },
      ]}
      step={editor.step}
      onStepChange={page.setEditorStep}
      onClose={page.closeEditor}
      showCloseButton={!isSaving}
      canMovePrev={isSaving ? false : undefined}
      finalStepAction={{
        label: t(isSaving ? 'actions.saving' : 'settings.forms.messaging.channel.add'),
        icon: isSaving
          ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          : <Plus className="h-3.5 w-3.5" aria-hidden />,
        onClick: () => page.saveEditor(),
        disabled: isSaving,
      }}
    >
      {editor.step === 0 ? (
        <UiOptionCardGroup
          value={editor.draft.kind}
          onChange={(value) => page.setDraftKind(value as AddableChannelKind)}
          options={kindOptions}
          ariaLabel={t('settings.forms.messaging.channel.stepKind')}
          columns={3}
        />
      ) : (
        <ChannelDetailsFields page={page} />
      )}
    </StepWizardShell>
  );
};
