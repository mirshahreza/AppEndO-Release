import React, { useState } from 'react';
import { BookOpenCheck } from 'lucide-react';
import { AppButton, AppDialogShell, DialogBody, DialogPrimaryHeader } from '../../../shared/ui';
import { BASE_COMPONENTS_BY_ID } from '../catalog/baseComponentCatalog';
import { BaseComponentsDecisionPanel } from './catalog/BaseComponentsDecisionPanel';

/** Opens the usage card (touchstone rules) of the active Base Components section (#116 step 2a). */
export const BaseComponentsUsageButton: React.FC<{ sectionId: string; sectionLabel: string }> = ({
  sectionId,
  sectionLabel,
}) => {
  const [open, setOpen] = useState(false);
  const component = BASE_COMPONENTS_BY_ID.get(sectionId);
  if (!component) return null;
  const close = () => setOpen(false);
  return (
    <>
      <AppButton intent="utility" size="sm" onClick={() => setOpen(true)} aria-label={`Usage rules for ${sectionLabel}`}>
        <BookOpenCheck className="h-3.5 w-3.5" />
        Usage
      </AppButton>
      {open ? (
        <AppDialogShell size="2xl" onClose={close} onBackdropClick={close} ariaLabel={`Usage — ${sectionLabel}`}>
          <DialogPrimaryHeader title={`Usage — ${sectionLabel}`} onClose={close} />
          <DialogBody>
            <BaseComponentsDecisionPanel component={component} />
          </DialogBody>
        </AppDialogShell>
      ) : null}
    </>
  );
};
