import React, { useState } from 'react';
import { useCultureT, useOptionalCulture } from '../../../core/culture/CultureContext';
import { pickOperationTitle } from './EndoApprovalCard';
import { AppButton } from '../../../shared/ui/AppButton';
import type { EndoFormOffer } from '../../../shared/api/contracts/ai/agentTypes';

type Choice = 'none' | 'opened' | 'chat';

/**
 * #31 (decision 18) — the operation the user asked for has a form in the app. Open the form goes
 * to its page with what the user already said filled in (they review and save it there);
 * Continue in chat sends a chat message, and the assistant goes on in chat.
 */
export const EndoFormOfferCard: React.FC<{
  offer: EndoFormOffer;
  /** True while the chat is busy: Continue in chat waits. */
  disabled?: boolean;
  onOpenForm?: (offer: EndoFormOffer) => void;
  onContinueInChat?: (text: string) => void;
}> = ({ offer, disabled = false, onOpenForm, onContinueInChat }) => {
  const t = useCultureT();
  const cultureId = useOptionalCulture()?.cultureId ?? 'us';
  const [choice, setChoice] = useState<Choice>('none');
  const name = pickOperationTitle(offer, cultureId, t) ?? offer.operationId;

  return (
    <div className="mb-2 rounded border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-[11px] text-sky-950" data-testid="endo-form-offer-card">
      <p className="font-medium">{t('endo.formOffer.title')}</p>
      <p className="mt-0.5 font-medium" data-testid="endo-form-offer-name">{offer.source.formLabel || name}</p>
      {offer.source.formLabel ? <p className="mt-0.5 text-[10px] text-sky-800">{name}</p> : null}
      {choice === 'none' ? (
        <>
          <p className="mt-1 text-[10px] text-sky-800">{t('endo.formOffer.hint')}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <AppButton
              type="button"
              size="sm"
              intent="primary"
              disabled={!onOpenForm}
              onClick={() => {
                setChoice('opened');
                onOpenForm?.(offer);
              }}
            >
              {t('endo.formOffer.open')}
            </AppButton>
            <AppButton
              type="button"
              size="sm"
              intent="secondary"
              disabled={disabled || !onContinueInChat}
              onClick={() => {
                setChoice('chat');
                onContinueInChat?.(t('endo.formOffer.continueMessage'));
              }}
            >
              {t('endo.formOffer.continue')}
            </AppButton>
          </div>
        </>
      ) : (
        <p className="mt-1 text-[10px] font-medium" role="status">
          {t(choice === 'opened' ? 'endo.formOffer.opened' : 'endo.formOffer.continued')}
        </p>
      )}
    </div>
  );
};
