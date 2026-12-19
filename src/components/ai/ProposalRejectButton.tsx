import React, { useState } from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import {
  PROPOSAL_REJECT_REASON_TAGS,
  type ProposalRejectReasonTag,
} from '../../shared/api/contracts/ai/proposalOutcomeTypes';
import { AppSplitButton, SplitButtonMenuItem } from '../../shared/ui/AppSplitButton';

type ProposalRejectButtonProps = {
  label: string;
  /**
   * Icon-only trigger (applied-changes footer): the whole button opens the menu, whose first
   * item rejects without a reason. Without it, the main part rejects at once.
   */
  icon?: React.ReactNode;
  title?: string;
  disabled?: boolean;
  /** Called with the picked reason, or without one when the main button is clicked. */
  onReject: (reasonTag?: ProposalRejectReasonTag) => void;
};

/**
 * Reject a proposal, optionally saying why (#331 P1/P4). The main part rejects right away;
 * the menu lists the reject reasons that the proposal outcome telemetry stores.
 */
export const ProposalRejectButton: React.FC<ProposalRejectButtonProps> = ({
  label,
  icon,
  title,
  disabled = false,
  onReject,
}) => {
  const t = useOptionalCultureT();
  const [isOpen, setIsOpen] = useState(false);
  const iconOnly = icon !== undefined;

  return (
    <AppSplitButton
      intent="cancel"
      size="sm"
      label={iconOnly ? undefined : label}
      icon={icon}
      hideChevron={iconOnly}
      title={title}
      disabled={disabled}
      menuFixed
      menuAlign="start"
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      onPrimaryClick={iconOnly ? undefined : () => onReject()}
      menuAriaLabel={t('endo.proposalReject.menuTrigger')}
      triggerAriaLabel={label}
    >
      {iconOnly ? (
        <SplitButtonMenuItem
          data-testid="proposal-reject-reason-none"
          onClick={() => {
            setIsOpen(false);
            onReject();
          }}
        >
          {t('endo.proposalReject.noReason')}
        </SplitButtonMenuItem>
      ) : null}
      {PROPOSAL_REJECT_REASON_TAGS.map((reasonTag) => (
        <SplitButtonMenuItem
          key={reasonTag}
          data-testid={`proposal-reject-reason-${reasonTag}`}
          onClick={() => {
            setIsOpen(false);
            onReject(reasonTag);
          }}
        >
          {t(`endo.proposalReject.reason.${reasonTag}`)}
        </SplitButtonMenuItem>
      ))}
    </AppSplitButton>
  );
};
