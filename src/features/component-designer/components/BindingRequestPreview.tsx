import * as React from 'react';
import type { RequestPreviewSummary } from '../../../domain/component-designer/bindingPayloadPreview';
import { formatPayloadPreviewJson } from '../../../domain/component-designer/bindingPayloadPreview';
import { cn } from '../../../lib/utils';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { SubmitTarget, useWizardText, WizardCode } from './bindingWizardParts';

type BindingRequestPreviewProps = {
  summary: RequestPreviewSummary | null;
  className?: string;
};

export const BindingRequestPreview: React.FC<BindingRequestPreviewProps> = ({ summary, className }) => {
  const { t } = useWizardText();

  if (!summary) {
    return null;
  }

  return (
    <div className={cn('ps-[4px] text-xs', TEXT_DEFAULT_CLASS, className)}>
      <p className={cn('font-semibold', TEXT_STRONG_CLASS)}>{t('designer.binding.formWizard.requestPreview')}</p>
      <p className="mt-1">{summary.createEndpoint ? <SubmitTarget method={summary.method} endpoint={summary.endpoint} createEndpoint={summary.createEndpoint} /> : <WizardCode>{summary.method} {summary.endpoint}</WizardCode>}</p>
      {summary.bodyEntries.length > 0 ? (
        <>
          <p className={cn('mt-2 font-semibold', TEXT_STRONG_CLASS)}>{t('designer.binding.preview.body')}</p>
          <pre
            dir="ltr"
            className={cn(
              'mt-1 max-h-32 overflow-auto rounded-md border p-2 font-mono text-xs',
              BORDER_DEFAULT_CLASS,
              SURFACE_BG_CLASS,
              TEXT_SECONDARY_CLASS,
            )}
          >
            {formatPayloadPreviewJson(summary.bodyEntries)}
          </pre>
        </>
      ) : null}
      {summary.onSuccess ? (
        <p className="mt-2 text-emerald-800">
          {t('designer.binding.preview.onSuccess')}{' '}{summary.onSuccess}
        </p>
      ) : null}
    </div>
  );
};
