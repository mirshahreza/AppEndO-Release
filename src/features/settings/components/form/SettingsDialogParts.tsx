import React from 'react';
import { Loader2, X } from 'lucide-react';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { AppButton } from '../../../../shared/ui/AppButton';
import { TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';

/** Chrome shared by the Settings dialogs: header icon, error line, footer buttons, busy close guard. */

const ignoreClose = (): void => undefined;

/** Close wiring for `CreateEditModalShell`: a dialog cannot be dismissed while its save is running. */
export const settingsDialogCloseProps = (isBusy: boolean, onClose: () => void) => ({
  onClose: isBusy ? ignoreClose : onClose,
  closeOnEscape: !isBusy,
  showCloseButton: !isBusy,
});

/** Isolates a technical value (id, URL) inside a translated plain string on right-to-left screens. */
export const isolateText = (value: string | number): string => `\u2068${value}\u2069`;

/** Names the row a row button acts on, for example "Remove header: X-Api-Key". */
export const rowActionLabel = (action: string, item: string): string => (
  item.trim() ? `${action}: ${isolateText(item.trim())}` : action
);

export const SettingsDialogTitle: React.FC<{
  icon: React.ReactNode;
  children: React.ReactNode;
}> = ({ icon, children }) => (
  <span className="inline-flex min-w-0 items-center gap-2">
    <span className="inline-flex shrink-0" aria-hidden>{icon}</span>
    <span className="min-w-0 truncate">{children}</span>
  </span>
);

/** Says why Save is off while the saved settings are still loading. Not an error, so it stays neutral. */
export const SettingsDialogNotLoaded: React.FC = () => {
  const t = useSettingsFormT();
  return <p role="status" className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('settings.dialog.notLoaded')}</p>;
};

export const SettingsDialogError: React.FC<{ message?: string | null }> = ({ message }) => (
  message ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{message}</bdi></p> : null
);

export const SettingsDialogCancelButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled = false, label }) => {
  const t = useSettingsFormT();
  return (
    <AppButton intent="cancel" size="sm" onClick={onClick} disabled={disabled}>
      <X className="h-3.5 w-3.5" aria-hidden />
      {label ?? t('actions.cancel')}
    </AppButton>
  );
};

export const SettingsDialogSubmitButton: React.FC<{
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  isBusy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  testId?: string;
}> = ({ onClick, icon, label, isBusy = false, busyLabel, disabled = false, testId }) => {
  const t = useSettingsFormT();
  return (
    <AppButton
      intent="primary"
      size="sm"
      onClick={onClick}
      disabled={disabled || isBusy}
      aria-busy={isBusy || undefined}
      data-testid={testId}
    >
      {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : icon}
      {isBusy ? (busyLabel ?? t('actions.saving')) : label}
    </AppButton>
  );
};
