import {
    AlertTriangle,
    Check,
    ChevronDown,
    Loader2,
    X
} from 'lucide-react';
import React, { useState } from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { cn } from '../../lib/utils';
import type { AgentPlanPayload, PostApplyVerificationResult, PromptTaskDecompositionPayload } from '../../shared/api/contracts/ai/agentTypes';
import { withCultureVars } from './endoPanelChrome';
import { formatApproxTurnTokensK } from './endoPanelTokens';
import type { AgentToolStep, ChatMessage } from './endoPanelTypes';

export const summarizeAgentPlan = (plan: AgentPlanPayload, t: TranslationFn): string => (
  plan.steps.length === 1
    ? t('endo.plan.stepsOne')
    : withCultureVars(t('endo.plan.stepsMany'), { count: plan.steps.length })
);

export const summarizeTaskDecomposition = (decomposition: PromptTaskDecompositionPayload, t: TranslationFn): string => (
  decomposition.workUnits.length === 1
    ? t('endo.taskBreakdown.oneUnit')
    : withCultureVars(t('endo.taskBreakdown.manyUnits'), { count: decomposition.workUnits.length })
);

export const TaskDecompositionDetails = ({ decomposition }: { decomposition: PromptTaskDecompositionPayload }) => {
  const t = useCultureT();

  return (
  <div className="space-y-1 text-[10px] leading-relaxed text-slate-600">
    <p className="text-[8px] font-semibold uppercase tracking-wide text-slate-500">{t('endo.taskBreakdown.title')}</p>
    <p className="font-medium text-slate-700">{decomposition.summary}</p>
    <ol className="list-decimal space-y-0.5 ps-4">
      {decomposition.workUnits.map((unit) => (
        <li key={unit}>{unit}</li>
      ))}
    </ol>
    {decomposition.assumptions?.length ? (
      <div className="text-slate-500">
        <p className="font-medium">{t('endo.taskBreakdown.assumptions')}</p>
        <ul className="list-disc ps-4">
          {decomposition.assumptions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    ) : null}
    {decomposition.openQuestions?.length ? (
      <div className="text-amber-800">
        <p className="font-medium">{t('endo.taskBreakdown.openQuestions')}</p>
        <ul className="list-disc ps-4">
          {decomposition.openQuestions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    ) : null}
  </div>
  );
};

export const TaskDecompositionDisclosure = ({ decomposition }: { decomposition: PromptTaskDecompositionPayload }) => {
  const t = useCultureT();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="mb-1.5 select-text">
      <button
        type="button"
        className="inline-flex max-w-full cursor-pointer items-center gap-1.5 text-left text-[9px] text-slate-500 transition-colors hover:text-slate-700"
        aria-expanded={expanded}
        aria-label={expanded ? t('endo.taskBreakdown.hideDetails') : t('endo.taskBreakdown.showDetails')}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className="min-w-0 truncate">{summarizeTaskDecomposition(decomposition, t)}</span>
        <ChevronDown className={cn('h-3 w-3 shrink-0 text-slate-400 transition-transform', expanded && 'rotate-180')} />
      </button>
      {expanded ? (
        <div className="mt-1 border-s border-slate-200 ps-2.5">
          <TaskDecompositionDetails decomposition={decomposition} />
        </div>
      ) : null}
    </div>
  );
};

export const VibePlanDetails = ({ plan }: { plan: AgentPlanPayload }) => {
  const t = useCultureT();

  return (
  <div className="space-y-1">
    <p className="font-medium text-slate-700">{plan.intent}</p>
    <ol className="list-decimal space-y-0.5 ps-4 text-slate-600">
      {plan.steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
    {plan.targetFiles.length ? (
      <p className="text-slate-500">
        {t('endo.plan.surface')} {plan.targetFiles.join(', ')}
      </p>
    ) : null}
  </div>
  );
};

export const VibePlanDisclosure = ({ plan }: { plan: AgentPlanPayload }) => {
  const t = useCultureT();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="mb-1.5 select-text">
      <button
        type="button"
        className="inline-flex max-w-full cursor-pointer items-center gap-1.5 text-left text-[11px] text-slate-500 transition-colors hover:text-slate-700"
        aria-expanded={expanded}
        aria-label={expanded ? t('endo.plan.hideDetails') : t('endo.plan.showDetails')}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className="min-w-0 truncate">{summarizeAgentPlan(plan, t)}</span>
        <ChevronDown className={cn('h-3 w-3 shrink-0 text-slate-400 transition-transform', expanded && 'rotate-180')} />
      </button>
      {expanded ? (
        <div className="mt-1 border-s border-slate-200 ps-2.5">
          <VibePlanDetails plan={plan} />
        </div>
      ) : null}
    </div>
  );
};

export const VibeVerificationPanel = ({
  verification,
}: {
  verification: PostApplyVerificationResult;
}) => {
  const t = useCultureT();

  return (
  <div className={cn(
    'mb-2 rounded-lg border px-3 py-2.5 text-[11px]',
    verification.ok ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-rose-200 bg-rose-50/70 text-rose-900',
  )}
  >
    <div className="flex items-center gap-1.5 font-semibold">
      {verification.ok ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
      )}
      {verification.ok ? t('endo.verification.passed') : t('endo.verification.failed')}
    </div>
    <ul className="mt-2 space-y-1.5">
      {verification.checks.map((check) => (
        <li key={check.id} className="flex items-start gap-1.5 text-[10px] leading-relaxed">
          {check.ok ? (
            <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
          ) : (
            <X className="mt-0.5 h-3 w-3 shrink-0 text-rose-600" />
          )}
          <span>{check.message}</span>
        </li>
      ))}
    </ul>
  </div>
  );
};

export const summarizeAgentToolSteps = (steps: AgentToolStep[], t: TranslationFn): string => {
  const readFileCount = steps.filter((step) => step.name === 'read_file').length;
  if (readFileCount > 0 && readFileCount === steps.length) {
    return readFileCount === 1
      ? t('endo.tools.readOneFile')
      : withCultureVars(t('endo.tools.readManyFiles'), { count: readFileCount });
  }

  const searchCount = steps.filter((step) => step.name === 'search_codebase').length;
  if (searchCount > 0 && searchCount === steps.length) {
    return searchCount === 1
      ? t('endo.tools.searchedCodebase')
      : withCultureVars(t('endo.tools.searchedCodebaseCount'), { count: searchCount });
  }

  const globCount = steps.filter((step) => step.name === 'glob_files').length;
  if (globCount > 0 && globCount === steps.length) {
    return globCount === 1
      ? t('endo.tools.scannedOnePath')
      : withCultureVars(t('endo.tools.scannedManyPaths'), { count: globCount });
  }

  const writeCount = steps.filter((step) => step.name === 'write_file' || step.name === 'apply_patch').length;
  if (writeCount > 0 && writeCount === steps.length) {
    return writeCount === 1
      ? t('endo.tools.updatedOneFile')
      : withCultureVars(t('endo.tools.updatedManyFiles'), { count: writeCount });
  }

  const errorCount = steps.filter((step) => step.status === 'error' || step.result?.ok === false).length;
  if (errorCount > 0) {
    const successCount = steps.length - errorCount;
    if (successCount === 0) {
      return errorCount === 1
        ? t('endo.tools.oneStepFailed')
        : withCultureVars(t('endo.tools.manyStepsFailed'), { count: errorCount });
    }
    return successCount === 1
      ? withCultureVars(t('endo.tools.completedWithFailures'), { success: successCount, failed: errorCount })
      : withCultureVars(t('endo.tools.completedWithFailuresPlural'), { success: successCount, failed: errorCount });
  }

  return steps.length === 1
    ? t('endo.tools.completedOneStep')
    : withCultureVars(t('endo.tools.completedManySteps'), { count: steps.length });
};

export const ThinkingAnimatedLabel = ({ className }: { className?: string }) => {
  const t = useCultureT();

  return (
  <span className={cn('inline-flex items-baseline', className)} aria-label={t('endo.thinking.ariaLabel')}>
    <span>{t('endo.thinking.label')}</span>
    <span aria-hidden className="inline-flex min-w-[0.95rem]">
      {THINKING_DOT_DELAYS_MS.map((delayMs) => (
        <span
          key={delayMs}
          className="animate-pulse"
          style={{ animationDelay: `${delayMs}ms`, animationDuration: '1.1s' }}
        >
          .
        </span>
      ))}
    </span>
  </span>
  );
};

export const THINKING_DOT_DELAYS_MS = [0, 180, 360] as const;

export const AgentThinkingIndicator = ({
  steps,
  thinking,
  taskDecomposition,
  plan,
  isActive = false,
}: {
  steps?: AgentToolStep[];
  thinking?: string;
  taskDecomposition?: PromptTaskDecompositionPayload;
  plan?: AgentPlanPayload;
  isActive?: boolean;
}) => {
  const t = useCultureT();
  const [expanded, setExpanded] = useState(false);
  const safeSteps = steps ?? [];
  const hasSteps = safeSteps.length > 0;
  const hasTaskBreakdown = Boolean(taskDecomposition);
  const hasPlan = Boolean(plan);
  const isRunning = isActive || Boolean(thinking) || safeSteps.some((step) => step.status === 'running');
  const hasExpandableDetails = Boolean(thinking) || hasSteps || hasTaskBreakdown || hasPlan;

  if (!thinking && !hasSteps && !hasTaskBreakdown && !hasPlan && !isActive) return null;

  const completedSummary = hasSteps
    ? summarizeAgentToolSteps(safeSteps, t)
    : hasPlan && plan
      ? summarizeAgentPlan(plan, t)
      : hasTaskBreakdown && taskDecomposition
        ? summarizeTaskDecomposition(taskDecomposition, t)
        : t('endo.thinking.done');

  return (
    <div className="mb-1.5 select-text">
      <button
        type="button"
        className={cn(
          'inline-flex max-w-full items-center gap-1.5 text-left text-[11px] text-slate-500',
          hasExpandableDetails && 'cursor-pointer transition-colors hover:text-slate-700',
        )}
        aria-expanded={expanded}
        aria-label={isRunning ? t('endo.thinking.showDetails') : t('endo.thinking.showCompleted')}
        disabled={!hasExpandableDetails}
        onClick={() => {
          if (hasExpandableDetails) {
            setExpanded((open) => !open);
          }
        }}
      >
        {isRunning ? (
          <Loader2 className="h-3 w-3 shrink-0 animate-spin text-amber-600" aria-hidden />
        ) : null}
        <span className="min-w-0 truncate">
          {isRunning ? <ThinkingAnimatedLabel className="text-slate-500" /> : completedSummary}
        </span>
        {hasExpandableDetails ? (
          <ChevronDown className={cn('h-3 w-3 shrink-0 text-slate-400 transition-transform', expanded && 'rotate-180')} />
        ) : null}
      </button>

      {expanded && hasExpandableDetails ? (
        <div className="mt-1 space-y-1.5 border-s border-slate-200 ps-2.5 text-[10px] leading-relaxed text-slate-600">
          {thinking ? (
            <p className="text-amber-700">{thinking}</p>
          ) : isRunning ? (
            <p className="text-amber-700">{t('endo.thinking.working')}</p>
          ) : null}
          {taskDecomposition ? <TaskDecompositionDetails decomposition={taskDecomposition} /> : null}
          {plan ? <VibePlanDetails plan={plan} /> : null}
          {safeSteps.map((step) => (
            <div key={step.id} className="flex items-start gap-1.5">
              {step.status === 'running' ? (
                <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-cyan-600" />
              ) : step.status === 'error' || step.result?.ok === false ? (
                <X className="mt-0.5 h-3 w-3 shrink-0 text-rose-600" />
              ) : (
                <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
              )}
              <div className="min-w-0">
                <span className="font-medium text-slate-700">{step.name}</span>
                {step.result?.summary ? (
                  <p className="mt-0.5 text-slate-500">{step.result.summary}</p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const ChatTurnTokenUsageLabel: React.FC<{
  inputTokens: number;
  outputTokens: number;
  telemetry?: ChatMessage['turnTelemetry'];
  align: 'start' | 'end';
}> = ({
  inputTokens,
  outputTokens,
  telemetry,
  align,
}) => {
  const ctxLabel = telemetry?.tokensEstimate !== undefined
    ? formatApproxTurnTokensK(telemetry.tokensEstimate)
    : null;
  const budgetLabel = telemetry?.tokensBudget !== undefined
    ? formatApproxTurnTokensK(telemetry.tokensBudget)
    : null;

  return (
  <p
    className={cn(
      'mt-1 px-1 text-[10px] leading-none text-slate-400/65',
      align === 'end' ? 'text-end' : 'text-start',
    )}
    aria-label={`Approximate token usage: ${inputTokens} input, ${outputTokens} output`}
  >
    In {formatApproxTurnTokensK(inputTokens)}
    {' · '}
    Out {formatApproxTurnTokensK(outputTokens)}
    {ctxLabel ? (
      <>
        {' · '}
        Ctx {ctxLabel}
        {budgetLabel ? ` / ${budgetLabel}` : ''}
      </>
    ) : null}
    {telemetry?.retrievalOperationCount !== undefined ? (
      <>
        {' · '}
        Ret {telemetry.retrievalOperationCount}
      </>
    ) : null}
    {telemetry?.draftToolCount !== undefined ? (
      <>
        {' · '}
        Draft {telemetry.draftToolCount}
      </>
    ) : null}
    {' · in k'}
  </p>
  );
};
