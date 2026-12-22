import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightCircle, CheckCircle2, Loader2, UploadCloud, XCircle } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { workflowsApi, WorkflowsApiError } from '../api/workflowsApi';
import type { WorkflowDesignerProjection, WorkflowInstanceMigrationImpact } from '../types';
import { ConfirmDialogShell } from '../../../shared/ui';
import { cn } from '../../../lib/utils';

const MIGRATION_BLOCK_REASON_KEYS: Record<string, string> = {
  VARIABLES_CHANGED: 'workflows.publish.reason.variables',
  POLICIES_CHANGED: 'workflows.publish.reason.policies',
  NODE_REMOVED: 'workflows.publish.reason.nodeRemoved',
  NODE_CHANGED: 'workflows.publish.reason.nodeChanged',
  EDGES_CHANGED: 'workflows.publish.reason.edgesChanged',
};

const BLOCKED_PREVIEW_LIMIT = 8;

const usePublishText = () => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  return (key: string, params: Record<string, string | number> = {}) => interpolateOperationsTemplate(
    t(`workflows.publish.${key}`),
    Object.fromEntries(Object.entries(params).map(([name, value]) => [
      name,
      typeof value === 'number' ? value.toLocaleString(locale) : value,
    ])),
  );
};

/**
 * p-99/WFT-8 — shown after a successful publish, only when the *previous* published revision still
 * has in-flight instances. Per the user's explicit scoping decision, this only ever offers the "safe
 * subset": an instance migrates only if every node its execution could still reach is byte-identical
 * between the two revisions — anything else is listed as blocked and left exactly where it is, never
 * force-migrated.
 */
const PostPublishMigrationOffer: React.FC<{
  impact: WorkflowInstanceMigrationImpact;
  migratedCount: number | null;
}> = ({ impact, migratedCount }) => {
  const t = useOptionalCultureT();
  const text = usePublishText();
  const blocked = impact.items.filter((item) => !item.safe);

  return (
    <div className="flex w-full flex-col gap-3 text-start text-xs text-slate-700">
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
        {text('done')}
      </p>

      <div className="flex flex-col gap-1">
        <p>{text('inFlight', { count: impact.totalConsidered })}</p>
        <p>
          {impact.migratableCount > 0
            ? text('canMigrate', { count: impact.migratableCount })
            : text('noneMigrate')}
        </p>
      </div>

      {blocked.length > 0 ? (
        <div className="text-start text-xs text-amber-800">
          <p className="font-semibold">{text('leftUntouched', { count: blocked.length })}</p>
          <ul className="mt-1 list-disc space-y-0.5 ps-5">
            {blocked.slice(0, BLOCKED_PREVIEW_LIMIT).map((item) => (
              <li key={item.instanceId}>
                {text('runReason', {
                  id: item.instanceId,
                  reason: t(MIGRATION_BLOCK_REASON_KEYS[item.reason?.code ?? ''] ?? 'workflows.publish.reason.unknown'),
                })}
              </li>
            ))}
            {blocked.length > BLOCKED_PREVIEW_LIMIT ? (
              <li>{text('more', { count: blocked.length - BLOCKED_PREVIEW_LIMIT })}</li>
            ) : null}
          </ul>
        </div>
      ) : null}

      {migratedCount !== null ? (
        <p role="status" className="font-semibold text-emerald-700">{text('migrated', { count: migratedCount })}</p>
      ) : null}
    </div>
  );
};

type ValidationIssue = { code: string; severity: string; message: string; nodeKey?: string };
type ValidationReport = { status: string; issuesJson: string };
type SemanticDiffResult = {
  identical: boolean;
  nodes: Array<{ kind: string; nodeKey: string; actionBindingChanged: boolean }>;
  edges: Array<{ kind: string; edgeKey: string }>;
  bindingImpactNodeKeys: string[];
};

type LoadPhase = 'idle' | 'loading' | 'done' | 'error';

const VALIDATION_START_DELAY_MS = 1000;
const VALIDATION_PROGRESS_MIN_MS = 2500;
const VALIDATION_PROGRESS_TICK_MS = 40;

const PublishDiffSection: React.FC<{
  phase: LoadPhase;
  diff: SemanticDiffResult | null;
  error: string | null;
  isFirstPublish: boolean;
  publishedRevisionLabel: string;
}> = ({ phase, diff, error, isFirstPublish, publishedRevisionLabel }) => {
  const text = usePublishText();
  const countKind = (items: Array<{ kind: string }> | undefined, kind: 'ADDED' | 'REMOVED' | null) => (
    (items ?? []).filter((item) => (kind
      ? item.kind === kind
      : item.kind !== 'ADDED' && item.kind !== 'REMOVED')).length
  );
  const summary = ([
    ['nodesAdded', countKind(diff?.nodes, 'ADDED')],
    ['nodesRemoved', countKind(diff?.nodes, 'REMOVED')],
    ['nodesChanged', countKind(diff?.nodes, null)],
    ['edgesAdded', countKind(diff?.edges, 'ADDED')],
    ['edgesRemoved', countKind(diff?.edges, 'REMOVED')],
    ['edgesChanged', countKind(diff?.edges, null)],
    ['bindings', diff?.nodes.filter((node) => node.actionBindingChanged).length ?? 0],
  ] as Array<[string, number]>).filter(([, count]) => count > 0);

  return (
    <div className="flex w-full flex-col gap-1.5 text-start text-xs text-slate-600">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="font-semibold text-slate-800">{text('changes')}</span>
        <span className="text-slate-500">{publishedRevisionLabel}</span>
      </div>

      {phase === 'loading' ? (
        <p className="flex items-center gap-2 text-slate-500">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
          {text('diffLoading')}
        </p>
      ) : null}

      {phase === 'error' ? (
        <p className="font-semibold text-rose-600"><bdi>{error ?? text('diffFailed')}</bdi></p>
      ) : null}

      {phase === 'done' && diff ? (
        <>
          <p>{text(diff.identical ? 'identical' : isFirstPublish ? 'first' : 'changed')}</p>
          {!diff.identical && summary.length > 0 ? (
            <ul className="flex list-disc flex-col gap-0.5 ps-5 text-slate-700">
              {summary.map(([key, count]) => <li key={key}>{text(key, { count })}</li>)}
            </ul>
          ) : null}
          {!diff.identical && !isFirstPublish && summary.length === 0 ? <p>{text('settingsOnly')}</p> : null}
        </>
      ) : null}
    </div>
  );
};

const ValidationProgressSection: React.FC<{
  phase: LoadPhase;
  report: ValidationReport | null;
  error: string | null;
  draftVersion: number;
}> = ({ phase, report, error, draftVersion }) => {
  const text = usePublishText();
  const issues: ValidationIssue[] = report ? (JSON.parse(report.issuesJson) as ValidationIssue[]) : [];
  const passed = phase === 'done' && report?.status === 'PASSED';
  const failed = phase === 'error' || (phase === 'done' && !passed);

  return (
    <div className="flex w-full flex-col gap-1.5 text-start text-xs">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="font-semibold text-slate-800">{text('validation')}</span>
        <span className="text-slate-500">{text('draftVersion', { version: draftVersion })}</span>
      </div>

      <p
        role="status"
        className={cn(
          'flex items-center gap-2',
          passed ? 'text-emerald-700' : failed ? 'font-semibold text-rose-600' : 'text-slate-500',
        )}
      >
        {passed ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
        ) : failed ? (
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        ) : (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
        )}
        <bdi>
          {passed
            ? text('validationPassed')
            : phase === 'error'
              ? error ?? text('validationError')
              : failed ? text('validationFailed') : text('validating')}
        </bdi>
      </p>

      {failed && issues.length > 0 ? (
        <ul className="max-h-32 space-y-1 overflow-y-auto py-0.5 ps-5 leading-5">
          {issues.map((issue, index) => (
            <li key={index} className={issue.severity === 'ERROR' ? 'text-rose-600' : 'text-amber-700'}>
              <bdi>
                {issue.message}
                {issue.nodeKey ? ` (${issue.nodeKey})` : ''}
              </bdi>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

/**
 * Publish confirmation dialog: loads semantic diff and runs draft validation automatically on open,
 * then enables Publish only after validation passes.
 */
export const WorkflowPublishDialog: React.FC<{
  open: boolean;
  definitionId: number;
  projection: WorkflowDesignerProjection;
  onClose: () => void;
  onPublished: () => void;
}> = ({ open, definitionId, projection, onClose, onPublished }) => {
  const t = useOptionalCultureT();
  const text = usePublishText();
  const [diff, setDiff] = useState<SemanticDiffResult | null>(null);
  const [diffPhase, setDiffPhase] = useState<LoadPhase>('idle');
  const [diffError, setDiffError] = useState<string | null>(null);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [validationPhase, setValidationPhase] = useState<LoadPhase>('idle');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [validationSettled, setValidationSettled] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const validationTimersRef = useRef<{ delay?: ReturnType<typeof setTimeout>; tick?: ReturnType<typeof setInterval> }>({});

  // p-99/WFT-8 — post-publish in-flight instance migration offer (only shown when the previous
  // published revision actually has migratable-or-not in-flight instances).
  const [migrationOfferOpen, setMigrationOfferOpen] = useState(false);
  const [migrationImpact, setMigrationImpact] = useState<WorkflowInstanceMigrationImpact | null>(null);
  const [migrationRevisionIds, setMigrationRevisionIds] = useState<{ from: number; to: number } | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [migratedCount, setMigratedCount] = useState<number | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    setDiff(null);
    setDiffPhase('loading');
    setDiffError(null);
    setReport(null);
    setValidationPhase('idle');
    setValidationError(null);
    setValidationSettled(false);
    setPublishError(null);
    setMigrationOfferOpen(false);
    setMigrationImpact(null);
    setMigrationRevisionIds(null);
    setMigrating(false);
    setMigratedCount(null);
    setMigrationError(null);

    let cancelled = false;

    void workflowsApi
      .getPublishDiff(definitionId)
      .then((result) => {
        if (cancelled) return;
        setDiff(result.diff as SemanticDiffResult);
        setDiffPhase('done');
      })
      .catch((error) => {
        if (cancelled) return;
        setDiffError(formatDeleteErrorMessage(error, t, 'workflows.publish.diffFailed'));
        setDiffPhase('error');
      });

    validationTimersRef.current.delay = setTimeout(() => {
      if (cancelled) return;

      setValidationPhase('loading');
      const startedAt = Date.now();
      let apiFinished = false;
      let apiReport: ValidationReport | null = null;
      let apiError: string | null = null;

      const settleValidation = () => {
        if (cancelled || !apiFinished) return;
        const elapsed = Date.now() - startedAt;
        if (elapsed < VALIDATION_PROGRESS_MIN_MS) return;

        if (validationTimersRef.current.tick) {
          clearInterval(validationTimersRef.current.tick);
          validationTimersRef.current.tick = undefined;
        }

        if (apiError) {
          setValidationError(apiError);
          setValidationPhase('error');
        } else {
          setReport(apiReport);
          setValidationPhase('done');
        }
        setValidationSettled(true);
      };

      validationTimersRef.current.tick = setInterval(() => {
        if (cancelled) return;
        settleValidation();
      }, VALIDATION_PROGRESS_TICK_MS);

      void workflowsApi
        .validateDraft(definitionId, projection.draftVersion)
        .then((result) => {
          if (cancelled) return;
          apiReport = result.report as ValidationReport;
        })
        .catch((error) => {
          if (cancelled) return;
          apiError = formatDeleteErrorMessage(error, t, 'workflows.publish.validationError');
        })
        .finally(() => {
          if (cancelled) return;
          apiFinished = true;
          settleValidation();
        });
    }, VALIDATION_START_DELAY_MS);

    return () => {
      cancelled = true;
      if (validationTimersRef.current.delay) {
        clearTimeout(validationTimersRef.current.delay);
        validationTimersRef.current.delay = undefined;
      }
      if (validationTimersRef.current.tick) {
        clearInterval(validationTimersRef.current.tick);
        validationTimersRef.current.tick = undefined;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new translation must not restart the checks
  }, [open, definitionId, projection.draftVersion]);

  const canPublish = validationSettled && validationPhase === 'done' && report?.status === 'PASSED';

  const handlePublish = async () => {
    setPublishing(true);
    setPublishError(null);
    try {
      const result = await workflowsApi.publish(definitionId, projection.draftVersion);
      const newRevision = result.revision as { id: number };
      const previousRevisionId = projection.currentPublishedRevision?.id ?? null;

      if (previousRevisionId !== null && previousRevisionId !== newRevision.id) {
        try {
          const { impact } = await workflowsApi.getInstanceMigrationImpact(previousRevisionId, newRevision.id);
          if (impact.totalConsidered > 0) {
            setMigrationImpact(impact);
            setMigrationRevisionIds({ from: previousRevisionId, to: newRevision.id });
            setMigrationOfferOpen(true);
            return;
          }
        } catch {
          // A failed impact check must never block a publish that already succeeded — just skip the offer.
        }
      }
      onPublished();
    } catch (error) {
      if (error instanceof WorkflowsApiError && error.code === 'WF_DEF_STALE_DRAFT_VERSION') {
        setPublishError(t('workflows.publish.staleDraft'));
      } else {
        setPublishError(formatDeleteErrorMessage(error, t, 'workflows.publish.failed'));
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleMigrateNow = async () => {
    if (!migrationRevisionIds) return;
    setMigrating(true);
    setMigrationError(null);
    try {
      const { impact } = await workflowsApi.migrateInstances(migrationRevisionIds.from, migrationRevisionIds.to);
      setMigratedCount(impact.migratedCount);
    } catch (error) {
      setMigrationError(formatDeleteErrorMessage(error, t, 'workflows.publish.migrateFailed'));
    } finally {
      setMigrating(false);
    }
  };

  const handleMigrationOfferDone = () => {
    setMigrationOfferOpen(false);
    onPublished();
  };

  const publishedRevisionLabel = projection.currentPublishedRevision
    ? text('revision', { number: projection.currentPublishedRevision.revisionNumber })
    : text('notPublished');

  if (migrationOfferOpen && migrationImpact) {
    const canMigrate = migrationImpact.migratableCount > 0 && migratedCount === null;
    return (
      <ConfirmDialogShell
        open={open}
        title={text('title')}
        icon={<UploadCloud className="h-4 w-4" />}
        iconToneClassName="text-emerald-600"
        size="md"
        onClose={handleMigrationOfferDone}
        cancelLabel={t('actions.close')}
        hideConfirm={!canMigrate}
        onConfirm={() => { void handleMigrateNow(); }}
        confirmIntent="primary"
        confirmLabel={text('migrate', { count: migrationImpact.migratableCount })}
        confirmIcon={<ArrowRightCircle className="h-3.5 w-3.5 rtl:rotate-180" />}
        isConfirming={migrating}
        error={migrationError}
      >
        <PostPublishMigrationOffer impact={migrationImpact} migratedCount={migratedCount} />
      </ConfirmDialogShell>
    );
  }

  return (
    <ConfirmDialogShell
      open={open}
      title={text('title')}
      icon={<UploadCloud className="h-4 w-4" />}
      iconToneClassName="text-emerald-600"
      size="md"
      onClose={onClose}
      onConfirm={() => { void handlePublish(); }}
      confirmLabel={text('confirm')}
      confirmIcon={<UploadCloud className="h-3.5 w-3.5" />}
      confirmIntent="primary"
      confirmDisabled={!canPublish}
      isConfirming={publishing}
      confirmingLabel={text('busy')}
      error={publishError}
    >
      <p className="text-start font-mono text-xs font-semibold break-words text-slate-700"><bdi>{projection.definition.key}</bdi></p>
      <PublishDiffSection
        phase={diffPhase}
        diff={diff}
        error={diffError}
        isFirstPublish={!projection.currentPublishedRevision}
        publishedRevisionLabel={publishedRevisionLabel}
      />
      <ValidationProgressSection
        phase={validationPhase}
        report={report}
        error={validationError}
        draftVersion={projection.draftVersion}
      />
    </ConfirmDialogShell>
  );
};
