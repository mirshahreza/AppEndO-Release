import * as React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type {
  BindingDiagnosticIssue,
  BindingHealthSummary as BindingHealthSummaryModel,
} from '../../../domain/component-designer/bindingDiagnostics';
import { cn } from '../../../lib/utils';
import { TEXT_DEFAULT_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { submitMethodText, useWizardText, WizardCode, type WizardText } from './bindingWizardParts';

type BindingHealthSummaryProps = {
  summary: BindingHealthSummaryModel;
  compact?: boolean;
};

const severityIcon = (severity: 'error' | 'warning' | 'info') => {
  if (severity === 'error') {
    return <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden />;
  }

  if (severity === 'warning') {
    return <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />;
  }

  return <Info className="mt-px h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden />;
};

/** Issues the wizards can show. Other ids keep the message of the diagnostics engine. */
const ISSUE_KEYS: Record<string, string> = {
  'grid-no-resource': 'designer.binding.health.gridNoResource',
  'grid-missing-resource': 'designer.binding.health.missingResource',
  'grid-missing-list-endpoint': 'designer.binding.health.missingEndpoint',
  'missing-resource': 'designer.binding.health.missingResource',
  'missing-endpoint': 'designer.binding.health.missingEndpoint',
  'missing-detail-url-params': 'designer.binding.health.missingUrlParams',
  'no-field-mappings': 'designer.binding.health.noFieldMappings',
  'partial-field-mappings': 'designer.binding.health.partialFieldMappings',
  'missing-primary-key': 'designer.binding.health.missingPrimaryKey',
};

const issueText = (
  issue: BindingDiagnosticIssue,
  summary: BindingHealthSummaryModel,
  { text }: WizardText,
): string => {
  const key = ISSUE_KEYS[issue.id];
  return key
    ? text(key, { count: summary.totalFieldCount - summary.mappedFieldCount })
    : issue.message;
};

export const BindingHealthSummary: React.FC<BindingHealthSummaryProps> = ({ summary, compact = false }) => {
  const wizardText = useWizardText();
  const { t, text } = wizardText;
  const hasConnection = Boolean(summary.connectedResourceId);

  if (!hasConnection && summary.issues.length === 0) {
    return null;
  }

  const mapped = text('designer.binding.health.fieldsMapped', {
    mapped: summary.mappedFieldCount,
    total: summary.totalFieldCount,
  });
  const submitMethod = submitMethodText(t, summary.submitMethod);

  return (
    <div className="ps-[4px] text-xs">
      {hasConnection ? (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
            <p className={cn('min-w-0 break-words font-semibold', TEXT_STRONG_CLASS)}>
              <bdi>{summary.connectedResourceName ?? summary.connectedResourceId}</bdi>
            </p>
          </div>

          <div className={cn('space-y-0.5 ps-5', TEXT_SECONDARY_CLASS)}>
            {!compact && summary.loadEndpoint ? (
              <p>
                {t('designer.binding.formWizard.previewLoad')}{' '}
                <WizardCode>{summary.loadEndpoint}</WizardCode>
              </p>
            ) : null}
            {!compact && summary.submitEndpoint ? (
              <p>
                {t('designer.binding.formWizard.previewSubmit')}{' '}
                {submitMethod ? <bdi>{submitMethod}{' '}</bdi> : null}
                <WizardCode>{summary.submitEndpoint}</WizardCode>
              </p>
            ) : null}
            {summary.countsFieldMappings === false ? null : <p>{mapped}</p>}
          </div>
        </div>
      ) : null}

      {summary.issues.length > 0 ? (
        <ul className={cn('space-y-1', hasConnection && 'mt-2')}>
          {summary.issues.map((issue) => (
            <li key={issue.id} className={cn('flex items-start gap-1.5', TEXT_DEFAULT_CLASS)}>
              {severityIcon(issue.severity)}
              <span className="min-w-0">{issueText(issue, summary, wizardText)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};
