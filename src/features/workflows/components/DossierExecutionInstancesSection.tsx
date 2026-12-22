import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../../../shared/ui/neutralTones';
import {
  AppButton,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  PAGE_TOOLBAR_SINGLE_ROW_CLASS,
  ToolbarFilterRadioGroup,
  type ToolbarFilterRadioOption,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import type { WorkflowDefinitionDossier, WorkflowExecutionInstanceStatusFilter, WorkflowInstanceInspectTarget } from '../types';
import { formatWorkflowAuditDateTime } from '../lib/workflowAuditMetadata';
import { workflowStatusLabel } from '../lib/workflowStatusLabel';
import { workflowStatusToneClass } from '../lib/workflowStatusTone';
import { workflowRuntimeApi } from '../api/workflowRuntimeApi';

const STATUS_FILTER_VALUES = ['CREATED', 'RUNNING', 'SUSPENDED', 'SUCCEEDED', 'FAILED', 'CANCELLED'] as const;

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{children}</h3>
);

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const t = useOptionalCultureT();
  return (
    <span className={cn('inline-flex rounded border px-1.5 py-0.5 text-xs font-semibold', workflowStatusToneClass(status))}>
      {workflowStatusLabel(t, status)}
    </span>
  );
};

type DossierInstance = WorkflowDefinitionDossier['instances'][number];

/** Node statuses this section considers "stuck and worth an operator nudge" for the batch-retry action. */
const RETRYABLE_NODE_STATUSES = new Set(['RETRYING']);

export const DossierExecutionInstancesSection: React.FC<{
  instances: DossierInstance[];
  workflowDefinitionKey: string;
  statusFilter: WorkflowExecutionInstanceStatusFilter;
  onStatusFilterChange: (value: WorkflowExecutionInstanceStatusFilter) => void;
  onInspect: (target: WorkflowInstanceInspectTarget) => void;
  /** Called once after a batch retry pass finishes, so the caller can reload the dossier (statuses will have changed). */
  onInstancesMutated?: () => void;
}> = ({ instances, workflowDefinitionKey, statusFilter, onStatusFilterChange, onInspect, onInstancesMutated }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const statusFilterOptions = useMemo<ReadonlyArray<ToolbarFilterRadioOption>>(
    () => STATUS_FILTER_VALUES.map((value) => ({ value, label: workflowStatusLabel(t, value) })),
    [t],
  );
  const [expandedInstanceId, setExpandedInstanceId] = useState<number | null>(null);
  const [batchRetrying, setBatchRetrying] = useState(false);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

  const filteredInstances = useMemo(
    () => (!statusFilter ? instances : instances.filter((instance) => instance.status === statusFilter)),
    [instances, statusFilter],
  );

  const retryCandidateInstances = useMemo(
    () => filteredInstances.filter((instance) => instance.nodes.some((n) => RETRYABLE_NODE_STATUSES.has(n.status))),
    [filteredInstances],
  );

  /**
   * Batch retry (Operations console gap — no bulk action existed before). The list-level dossier
   * projection only carries `{semanticNodeKey, status}` per node (no id/stateVersion — the CAS
   * fields `retryNode` needs), so this fetches a real inspection per candidate instance first, same
   * as opening it individually would, then retries every currently-RETRYING node it finds. Runs
   * sequentially (not `Promise.all`) so a slow/failing instance can't stall the others indefinitely
   * and the running counts stay easy to reason about; this is an infrequent admin action, not a hot path.
   */
  const handleBatchRetry = async () => {
    setBatchRetrying(true);
    setBatchNotice(null);
    let retried = 0;
    let failed = 0;
    let instancesTouched = 0;
    try {
      for (const instance of retryCandidateInstances) {
        try {
          const inspection = await workflowRuntimeApi.inspect(instance.id);
          const stuckNodes = inspection.nodeInstances.filter((n) => RETRYABLE_NODE_STATUSES.has(n.status));
          if (stuckNodes.length === 0) continue;
          instancesTouched += 1;
          for (const node of stuckNodes) {
            try {
              await workflowRuntimeApi.retryNode(node.id, node.stateVersion);
              retried += 1;
            } catch {
              failed += 1;
            }
          }
        } catch {
          failed += 1;
        }
      }
      setBatchNotice(
        retried === 0 && failed === 0
          ? t('workflows.dossier.retryNone')
          : [
            interpolateOperationsTemplate(t('workflows.dossier.retryDone'), {
              count: retried.toLocaleString(locale),
              runs: instancesTouched.toLocaleString(locale),
            }),
            failed > 0
              ? interpolateOperationsTemplate(t('workflows.dossier.retryFailed'), { count: failed.toLocaleString(locale) })
              : '',
          ].filter(Boolean).join(' '),
      );
    } finally {
      setBatchRetrying(false);
      onInstancesMutated?.();
    }
  };

  return (
    <section>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <SectionTitle>{t('workflows.dossier.runs')}</SectionTitle>
        <div className={cn(PAGE_TOOLBAR_SINGLE_ROW_CLASS, 'w-auto min-w-0 max-w-full border-0 p-0 lg:shrink-0')}>
          <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
            {retryCandidateInstances.length > 0 ? (
              <AppButton size="sm" intent="utility" disabled={batchRetrying} onClick={() => { void handleBatchRetry(); }}>
                <RefreshCw className={cn('h-3.5 w-3.5', batchRetrying && 'animate-spin')} />
                {batchRetrying ? t('errors.retrying') : interpolateOperationsTemplate(t('workflows.dossier.retryStuck'), { count: retryCandidateInstances.length.toLocaleString(locale) })}
              </AppButton>
            ) : null}
            <ToolbarFilterRadioGroup
              value={statusFilter}
              options={statusFilterOptions}
              onChange={(value) => onStatusFilterChange(value as WorkflowExecutionInstanceStatusFilter)}
              ariaLabel={t('workflows.dossier.filterAria')}
            />
          </div>
        </div>
      </div>
      {batchNotice ? <p role="status" className={cn('mt-1.5 text-xs', TEXT_SECONDARY_CLASS)}>{batchNotice}</p> : null}

      {instances.length === 0 ? (
        <p className={cn('mt-2 text-xs', TEXT_MUTED_CLASS)}>{t('workflows.dossier.noRuns')}</p>
      ) : filteredInstances.length === 0 ? (
        <p className={cn('mt-2 text-xs', TEXT_MUTED_CLASS)}>{t('workflows.dossier.noRunsMatch')}</p>
      ) : (
        <div className={cn('mt-2 overflow-hidden rounded-lg border', BORDER_DEFAULT_CLASS)}>
          <div className="max-h-80 overflow-auto">
            <table className="min-w-full border-collapse text-start text-xs">
              <thead className={cn('sticky top-0 z-10 bg-slate-50 text-xs font-semibold', TEXT_MUTED_CLASS)}>
                <tr className="bg-inherit">
                  <th className="px-2 py-2 text-start">{t('columns.common.id')}</th>
                  <th className="px-2 py-2 text-start">{t('columns.common.status')}</th>
                  <th className="px-2 py-2 text-start">{t('workflows.dossier.revision')}</th>
                  <th className="px-2 py-2 text-start">{t('workflows.dossier.startType')}</th>
                  <th className="px-2 py-2 text-start">{t('workflows.dossier.stepsColumn')}</th>
                  <th className="px-2 py-2 text-start">{t('workflows.dossier.waits')}</th>
                  <th className="px-2 py-2 text-start">{t('workflows.dossier.workItems')}</th>
                  <th className="px-2 py-2 text-start">{t('workflows.dossier.traces')}</th>
                  <th className="px-2 py-2 text-start">{t('columns.common.started')}</th>
                  <th className="px-2 py-2 text-start">{t('columns.common.updated')}</th>
                  <th className="sticky end-0 bg-inherit px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {filteredInstances.map((instance) => {
                  const expanded = expandedInstanceId === instance.id;
                  return (
                    <React.Fragment key={instance.id}>
                      <tr className={cn('border-t hover:bg-slate-50/80', BORDER_SUBTLE_CLASS)}>
                        <td className="px-2 py-2 font-mono">#{instance.id}</td>
                        <td className="whitespace-nowrap px-2 py-2"><StatusBadge status={instance.status} /></td>
                        <td className="px-2 py-2">{instance.revisionNumber.toLocaleString(locale)}</td>
                        <td className="px-2 py-2">{workflowStatusLabel(t, instance.startType ?? instance.startedByType)}</td>
                        <td className="px-2 py-2">{instance.activeNodeCount.toLocaleString(locale)}/{instance.nodeCount.toLocaleString(locale)}</td>
                        <td className="px-2 py-2">{instance.activeWaitCount.toLocaleString(locale)}</td>
                        <td className="px-2 py-2">{instance.openWorkItemCount.toLocaleString(locale)}</td>
                        <td className="px-2 py-2">{instance.traceCount.toLocaleString(locale)}</td>
                        <td className="min-w-24 px-2 py-2">{formatWorkflowAuditDateTime(instance.createdAt, locale)}</td>
                        <td className="min-w-24 px-2 py-2">{formatWorkflowAuditDateTime(instance.updatedAt, locale)}</td>
                        {/* Stays at the edge while the other columns scroll under it. */}
                        <td className={cn('sticky end-0 border-s px-2 py-2', BORDER_SUBTLE_CLASS, SURFACE_BG_CLASS)}>
                          <div className="flex items-center gap-1 whitespace-nowrap">
                            <AppButton
                              type="button"
                              intent="utility"
                              size="sm"
                              className="px-2"
                              onClick={() => onInspect({
                                id: instance.id,
                                workflowRevisionId: instance.workflowRevisionId,
                                revisionNumber: instance.revisionNumber,
                                workflowDefinitionKey,
                              })}
                            >
                              {t('workflows.dossier.inspect')}
                            </AppButton>
                            <AppButton
                              type="button"
                              intent="utility"
                              size="sm"
                              className="px-2"
                              aria-expanded={expanded}
                              onClick={() => setExpandedInstanceId(expanded ? null : instance.id)}
                            >
                              {t(expanded ? 'workflows.dossier.hideSteps' : 'workflows.dossier.stepsColumn')}
                            </AppButton>
                          </div>
                        </td>
                      </tr>
                      {expanded ? (
                        <tr className={cn('border-t bg-slate-50/60', BORDER_SUBTLE_CLASS)}>
                          <td colSpan={11} className="px-3 py-2">
                            <div className="flex flex-wrap gap-1.5">
                              {instance.nodes.length === 0 ? (
                                <span className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('workflows.dossier.noSteps')}</span>
                              ) : instance.nodes.map((node) => (
                                <span key={`${instance.id}-${node.semanticNodeKey}`} className={cn('inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
                                  <bdi className="font-mono">{node.semanticNodeKey}</bdi>
                                  <StatusBadge status={node.status} />
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className={cn('border-t bg-slate-50 px-3 py-1.5 text-xs', BORDER_DEFAULT_CLASS, TEXT_SECONDARY_CLASS)}>
            {filteredInstances.length === instances.length
              ? interpolateOperationsTemplate(t('workflows.dossier.runCount'), { count: instances.length.toLocaleString(locale) })
              : interpolateOperationsTemplate(t('workflows.dossier.runCountFiltered'), {
                shown: filteredInstances.length.toLocaleString(locale),
                count: instances.length.toLocaleString(locale),
              })}
          </div>
        </div>
      )}
    </section>
  );
};
