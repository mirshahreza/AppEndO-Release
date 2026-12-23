import React from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppToast } from '../AppToast';
import { ShellAppEndOButton, type ShellAppEndOButtonProps } from './ShellAppEndOButton';
import { usePortalAssistantBrand } from '../../../app/platform/usePortalAssistantBrand';
import { useEndoDisplayName } from './useEndoDisplayName';
import { useEndoShell } from './useEndoShell';

/**
 * Aria labels, tooltip and icon come from the agent display name (#467) and the portal's
 * assistant identity (#32), so callers do not pass them.
 */
export type ShellEndoControlProps = Omit<
  ShellAppEndOButtonProps,
  'openAriaLabel' | 'closeAriaLabel' | 'displayName' | 'iconUrl'
> & {
  showTrailingDivider?: boolean;
};

export const ShellEndoControl: React.FC<ShellEndoControlProps> = ({
  showTrailingDivider = true,
  isOpen,
  onOpenChange,
  ...buttonProps
}) => {
  const { aiEnabled, handleOpenChange, toast } = useEndoShell(isOpen, onOpenChange);
  const t = useOptionalCultureT();
  const displayName = useEndoDisplayName();
  const portalAssistant = usePortalAssistantBrand();

  if (!aiEnabled || !portalAssistant.enabled) {
    return null;
  }

  return (
    <>
      <ShellAppEndOButton
        {...buttonProps}
        isOpen={isOpen}
        onOpenChange={handleOpenChange}
        openAriaLabel={t('sharedUi.assistant.openNamed').replace('{name}', displayName)}
        closeAriaLabel={t('sharedUi.assistant.closeNamed').replace('{name}', displayName)}
        displayName={displayName}
        iconUrl={portalAssistant.iconUrl}
      />
      {showTrailingDivider ? (
        <div className="mx-1 hidden h-6 w-[2px] rounded-full bg-border-divider sm:block" />
      ) : null}
      {toast ? <AppToast type={toast.type} text={toast.text} /> : null}
    </>
  );
};
