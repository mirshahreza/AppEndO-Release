import React from 'react';
import { Check, ImageIcon, Loader2, X } from 'lucide-react';
import { AppButton, ConfirmDialogShell } from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS } from '../../../shared/ui/neutralTones';
import type { PwaIconSlot } from '../../../shared/lib/pwaAssets';
import { useSettingsFormT } from '../../../shared/settings/useSettingsFormT';

export type PwaApplyIconScope = 'all' | 'single';

const SLOT_LABEL_KEYS: Record<PwaIconSlot, string> = {
  '32': 'settings.forms.pwa.favicon32',
  '192': 'settings.forms.pwa.icon192',
  '512': 'settings.forms.pwa.icon512',
  maskable: 'settings.forms.pwa.maskable512',
};

type PwaApplyIconScopeDialogProps = {
  open: boolean;
  slot: PwaIconSlot;
  isApplying?: boolean;
  error?: string | null;
  onClose: () => void;
  onChoose: (scope: PwaApplyIconScope) => void;
};

export const PwaApplyIconScopeDialog: React.FC<PwaApplyIconScopeDialogProps> = ({
  open,
  slot,
  isApplying = false,
  error = null,
  onClose,
  onChoose,
}) => {
  const t = useSettingsFormT();
  const slotLabel = t(SLOT_LABEL_KEYS[slot]);
  // The spinner goes on the button that was pressed.
  const [chosen, setChosen] = React.useState<PwaApplyIconScope>('all');
  const choose = (scope: PwaApplyIconScope) => {
    setChosen(scope);
    onChoose(scope);
  };
  const renderChoice = (scope: PwaApplyIconScope, icon: React.ReactNode, label: string) => (
    <AppButton intent={scope === 'all' ? 'primary' : 'secondary'} size="sm" onClick={() => choose(scope)} disabled={isApplying}>
      {isApplying && chosen === scope ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon}
      {isApplying && chosen === scope ? t('settings.ui.applying') : label}
    </AppButton>
  );

  return (
    <ConfirmDialogShell
      open={open}
      size="md"
      title={t('settings.forms.pwa.applyScope.title')}
      icon={<ImageIcon className="h-4 w-4 text-indigo-600" />}
      iconToneClassName="text-indigo-600"
      tone="default"
      hideCancel
      hideConfirm
      onClose={onClose}
      isConfirming={isApplying}
      error={error}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} autoFocus disabled={isApplying}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          {renderChoice('single', <ImageIcon className="h-3.5 w-3.5" />, t('settings.ui.applyToThisSize'))}
          {renderChoice('all', <Check className="h-3.5 w-3.5" />, t('settings.ui.applyToAllSizes'))}
        </>
      )}
    >
      <p className={`text-start text-sm ${TEXT_DEFAULT_CLASS}`}>
        {t('settings.forms.pwa.applyScope.body', { slot: slotLabel })}
      </p>
    </ConfirmDialogShell>
  );
};
