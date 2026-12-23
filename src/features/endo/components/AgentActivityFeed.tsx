import { Check, Copy, ListTree, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { ToolResult } from '../../../shared/api/contracts/ai/agentTypes';

type AgentActivityStep = {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'done' | 'error';
  result?: ToolResult;
  activityTitle?: string;
  intention?: string;
  argsOneLiner?: string;
};

type AgentActivityFeedProps = {
  steps?: AgentActivityStep[];
  thinking?: string;
  /** Technical remarks about the run (turn profile, routing), listed above the steps. */
  notes?: string[];
  isActive?: boolean;
  defaultExpanded?: boolean;
  copyStepsText?: string;
};

type Translate = ReturnType<typeof useCultureT>;

const summarizeSteps = (steps: AgentActivityStep[], t: Translate): string => {
  if (steps.length === 0) return t('endo.thinking.done');
  const failed = steps.filter((step) => step.status === 'error' || step.result?.ok === false).length;
  const success = steps.length - failed;
  if (failed === 0) {
    return success === 1
      ? t('endo.tools.completedOneStep')
      : t('endo.tools.completedManySteps').replace('{count}', String(success));
  }
  if (success === 0) {
    return failed === 1
      ? t('endo.tools.oneStepFailed')
      : t('endo.tools.manyStepsFailed').replace('{count}', String(failed));
  }
  return t(success === 1 ? 'endo.tools.completedWithFailures' : 'endo.tools.completedWithFailuresPlural')
    .replace('{success}', String(success))
    .replace('{failed}', String(failed));
};

/** Activity timeline — always one status line; the steps show only when the user opens them (V4 UX-3). */
export const AgentActivityFeed = ({
  steps = [],
  thinking,
  notes = [],
  isActive = false,
  defaultExpanded,
  copyStepsText,
}: AgentActivityFeedProps) => {
  const t = useCultureT();
  const isRunning = isActive || Boolean(thinking) || steps.some((step) => step.status === 'running');
  // Only the user opens or closes the details: neither running nor failing does.
  const [expanded, setExpanded] = useState(defaultExpanded ?? false);
  const [copyFeedbackVisible, setCopyFeedbackVisible] = useState(false);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const hasSteps = steps.length > 0;
  const hasExpandableDetails = Boolean(thinking) || hasSteps || notes.length > 0;
  const canCopySteps = Boolean(copyStepsText?.trim()) && !isRunning && hasSteps;
  const showExpanded = expanded;

  useEffect(() => () => {
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
  }, []);

  const handleCopySteps = useCallback(async () => {
    if (!copyStepsText?.trim()) return;
    try {
      await navigator.clipboard.writeText(copyStepsText);
      setCopyFeedbackVisible(true);
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setCopyFeedbackVisible(false);
        copyFeedbackTimerRef.current = null;
      }, 1500);
    } catch {
      // Clipboard unavailable.
    }
  }, [copyStepsText]);

  const toggleExpanded = useCallback(() => {
    if (hasExpandableDetails) {
      setExpanded((open) => !open);
    }
  }, [hasExpandableDetails]);

  if (!thinking && !hasSteps && !isActive) return null;

  return (
    <div className="mb-1.5 select-text" data-testid="agent-activity-feed">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          className={cn(
            'inline-flex min-w-0 flex-1 items-center gap-1.5 text-start text-[11px] text-slate-500',
            hasExpandableDetails && 'cursor-pointer transition-colors hover:text-slate-700',
          )}
          aria-expanded={showExpanded}
          aria-label={isRunning ? 'Agent activity details' : 'Completed steps'}
          disabled={!hasExpandableDetails}
          onClick={toggleExpanded}
        >
          {isRunning ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-amber-600" aria-hidden />
          ) : null}
          <span className="min-w-0 truncate text-slate-600">
            {isRunning
              ? t('endo.thinking.working')
              : summarizeSteps(steps, t)}
          </span>
        </button>
        {hasExpandableDetails ? (
          <button
            type="button"
            className={cn(
              'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-300 transition-colors',
              'hover:bg-slate-100/80 hover:text-slate-500',
              showExpanded && 'text-slate-400',
            )}
            aria-expanded={showExpanded}
            aria-label={showExpanded ? 'Hide activity details' : 'Show activity details'}
            title={showExpanded ? 'Hide details' : 'Details'}
            data-testid="agent-activity-details-toggle"
            onClick={toggleExpanded}
          >
            <ListTree className="h-3 w-3" strokeWidth={1.75} />
          </button>
        ) : null}
        {canCopySteps ? (
          <button
            type="button"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            aria-label={copyFeedbackVisible ? 'Copied activity' : 'Copy activity timeline'}
            title={copyFeedbackVisible ? 'Copied' : 'Copy steps'}
            onClick={() => { void handleCopySteps(); }}
          >
            <Copy className="h-3 w-3" />
          </button>
        ) : null}
      </div>
      {copyFeedbackVisible ? (
        <p className="mt-0.5 text-[9px] text-slate-500">Steps copied</p>
      ) : null}

      {showExpanded && hasExpandableDetails ? (
        <ol className="mt-1.5 space-y-1 border-s border-slate-200 ps-2.5 text-[10px] leading-relaxed">
          {notes.map((note) => <li key={note}>{note}</li>)}
          {thinking && isRunning ? (
            <li className="text-amber-700">{thinking}</li>
          ) : null}
          {steps.map((step) => {
            const title = step.activityTitle || step.name;
            return (
              <li key={step.id} className="flex items-start gap-1.5">
                {step.status === 'running' ? (
                  <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-cyan-600" />
                ) : step.status === 'error' || step.result?.ok === false ? (
                  <X className="mt-0.5 h-3 w-3 shrink-0 text-rose-600" />
                ) : (
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                )}
                <div className="min-w-0">
                  <span className="font-medium text-slate-700">{title}</span>
                  {step.intention ? (
                    <p className="mt-0.5 text-slate-500">{step.intention}</p>
                  ) : null}
                  {step.argsOneLiner ? (
                    <p className="mt-0.5 font-mono text-[9px] text-slate-500">{step.argsOneLiner}</p>
                  ) : null}
                  {step.result?.summary ? (
                    <p className="mt-0.5 text-slate-500">{step.result.summary}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
};
