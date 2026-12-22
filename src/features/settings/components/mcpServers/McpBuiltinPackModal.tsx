import React from 'react';
import { Blocks, Save } from 'lucide-react';
import type { AiCapabilityPack } from '../../../../shared/api/contracts/ai/capabilityPacks';
import { FeatureToggleField, FormSection } from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS } from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

type McpBuiltinPackModalProps = {
  open: boolean;
  pack: AiCapabilityPack | null;
  defaultEnabled: boolean;
  formError: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onDefaultEnabledChange: (enabled: boolean) => void;
};

export const McpBuiltinPackModal: React.FC<McpBuiltinPackModalProps> = ({
  open,
  pack,
  defaultEnabled,
  formError,
  isSaving,
  onClose,
  onSubmit,
  onDefaultEnabledChange,
}) => {
  const t = useSettingsFormT();
  if (!open || !pack) return null;

  const title = t(`settings.mcp.pack.${pack.id}.label`);

  return (
    <CreateEditModalShell
      size="xl"
      title={<SettingsDialogTitle icon={<Blocks className="h-4 w-4 text-violet-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={onSubmit}
            isBusy={isSaving}
            icon={<Save className="h-3.5 w-3.5" aria-hidden />}
            label={t('actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <div className="flex flex-col gap-1">
          <p className={cn('text-xs leading-relaxed', TEXT_SECONDARY_CLASS)}>
            {t(`settings.mcp.pack.${pack.id}.description`)}
          </p>
          <p className={cn('font-mono text-xs', TEXT_MUTED_CLASS)}><bdi>{pack.id}</bdi></p>
        </div>

        <SettingsDialogError message={formError} />

        <FeatureToggleField
          id="mcp-pack-default-enabled"
          checked={defaultEnabled}
          disabled={isSaving}
          onChange={onDefaultEnabledChange}
          title={t('settings.mcp.pack.defaultEnabled.label')}
          description={t('settings.mcp.pack.defaultEnabled.hint')}
        />

        <FormSection title={t('settings.mcp.pack.tools')} count={pack.toolNames.length}>
          <ul className="flex flex-col gap-1 ps-[4px]">
            {pack.toolNames.map((toolName) => (
              <li key={toolName} className={cn('font-mono text-xs', TEXT_SECONDARY_CLASS)}><bdi>{toolName}</bdi></li>
            ))}
          </ul>
        </FormSection>

        {pack.hasWriteTools ? (
          <p className="text-xs text-amber-800">{t('settings.mcp.pack.writeTools')}</p>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
