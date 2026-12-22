import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw } from 'lucide-react';
import { AppButton, CreateEditModalShell, QueryErrorPanel, TOOLBAR_FILTER_RADIO_ALL_VALUE } from '../../../shared/ui';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import { cn } from '../../../lib/utils';
import { workflowsApi } from '../api/workflowsApi';
import type { WorkflowDefinitionDossier, WorkflowExecutionInstanceStatus, WorkflowExecutionInstanceStatusFilter, WorkflowInstanceInspectTarget } from '../types';
import { formatWorkflowAuditActor, formatWorkflowAuditDateTime } from '../lib/workflowAuditMetadata';
import { workflowStatusLabel } from '../lib/workflowStatusLabel';
import { workflowStatusToneClass } from '../lib/workflowStatusTone';
import { WORKFLOW_DOSSIER_VIEW_TITLE_KEY, WorkflowDossierIcon } from './workflowDossierPresentation';
import { DossierExecutionInstancesSection } from './DossierExecutionInstancesSection';
import { WorkflowInstanceInspectPanel } from './WorkflowInstanceInspectPanel';

const EXECUTION_INSTANCE_STATUSES = new Set<WorkflowExecutionInstanceStatus>(['CREATED', 'RUNNING', 'SUSPENDED', 'SUCCEEDED', 'FAILED', 'CANCELLED']);

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{children}</h3>
);

const StatCard: React.FC<{ label: string; value: React.ReactNode; hint?: string; children?: React.ReactNode }> = ({ label, value, hint, children }) => (
  <div className={cn('rounded-lg border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
    <div className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{label}</div>
    <div className={cn('mt-0.5 text-sm font-semibold', TEXT_STRONG_CLASS)}>{value}</div>
    {hint ? <div className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}>{hint}</div> : null}
    {children}
  </div>
);

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const t = useOptionalCultureT();
  return (
    <span className={cn('inline-flex rounded border px-1.5 py-0.5 text-xs font-semibold', workflowStatusToneClass(status))}>
      {workflowStatusLabel(t, status)}
    </span>
  );
};

const AuditLine: React.FC<{ label: string; actor: string | null; at: string | null }> = ({ label, actor, at }) => {
  const locale = useOptionalCulture()?.locale;
  return (
  <div className={cn('rounded-lg border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
    <div className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{label}</div>
    <div className={cn('mt-0.5 text-sm font-semibold', TEXT_STRONG_CLASS)}><bdi>{formatWorkflowAuditActor(actor)}</bdi></div>
    <div className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}>{formatWorkflowAuditDateTime(at, locale)}</div>
  </div>
  );
};

const DossierBody: React.FC<{
  dossier: WorkflowDefinitionDossier;
  onInspectInstance: (target: WorkflowInstanceInspectTarget) => void;
  onInstancesMutated?: () => void;
}> = ({ dossier, onInspectInstance, onInstancesMutated }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const [instanceStatusFilter, setInstanceStatusFilter] = useState<WorkflowExecutionInstanceStatusFilter>(TOOLBAR_FILTER_RADIO_ALL_VALUE);
  const { definition, publication, publicationStatus, instanceSummary, revisions, instances, simulations, validationReports } = dossier;
  const statusCounts = Object.entries(instanceSummary.byStatus).filter(([, count]) => count > 0);
  const showLastPublished = Boolean(publicationStatus.lastPublishedAt || publicationStatus.lastPublishedBy);
  const showLastUnpublished = Boolean(publicationStatus.lastUnpublishedAt || publicationStatus.lastUnpublishedBy);

  return (
    <div className="space-y-5 p-4 text-sm">
      <section>
        <SectionTitle>{t('workflows.dossier.record')}</SectionTitle>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <AuditLine label={t('columns.common.created')} actor={definition.createdBy} at={definition.createdAt} />
          <AuditLine label={t('workflows.dossier.lastEdited')} actor={definition.updatedBy} at={definition.updatedAt} />
          {showLastPublished ? (
            <AuditLine
              label={t(publicationStatus.isPublished ? 'workflows.editor.published' : 'workflows.dossier.lastPublished')}
              actor={publicationStatus.lastPublishedBy}
              at={publicationStatus.lastPublishedAt}
            />
          ) : (
            <div className={cn('rounded-lg border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
              <div className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{t('workflows.editor.published')}</div>
              <div className={cn('mt-0.5 text-sm font-semibold', TEXT_MUTED_CLASS)}>{t('workflows.publish.notPublished')}</div>
              <div className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}>{t('workflows.dossier.noLiveRevision')}</div>
            </div>
          )}
          {showLastUnpublished ? (
            <AuditLine label={t('workflows.list.filter.unpublished')} actor={publicationStatus.lastUnpublishedBy} at={publicationStatus.lastUnpublishedAt} />
          ) : publicationStatus.isPublished && publication ? (
            <div className={cn('rounded-lg border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
              <div className={cn('flex items-center gap-1 text-xs font-semibold', TEXT_MUTED_CLASS)}>
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                {t('workflows.dossier.liveRevision')}
              </div>
              <div className={cn('mt-0.5 text-sm font-semibold', TEXT_STRONG_CLASS)}>{interpolateOperationsTemplate(t('workflows.dossier.revisionNumber'), { number: publication.revisionNumber.toLocaleString(locale) })}</div>
              <div className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}>{interpolateOperationsTemplate(t('workflows.publish.draftVersion'), { version: publication.sourceDraftVersion.toLocaleString(locale) })}</div>
            </div>
          ) : (
            <div className={cn('rounded-lg border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
              <div className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{t('workflows.list.filter.unpublished')}</div>
              <div className={cn('mt-0.5 text-sm font-semibold', TEXT_MUTED_CLASS)}>—</div>
              <div className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}>{t('workflows.dossier.neverUnpublished')}</div>
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('columns.common.status')} value={t(definition.isPublished ? 'workflows.list.filter.published' : 'workflows.list.filter.unpublished')} />
        <StatCard label={t('workflows.list.sort.draftVersion')} value={definition.draftVersion.toLocaleString(locale)} hint={`${interpolateOperationsTemplate(t('workflows.dossier.steps'), { count: definition.nodeCount.toLocaleString(locale) })} · ${interpolateOperationsTemplate(t('workflows.dossier.connections'), { count: definition.edgeCount.toLocaleString(locale) })}`} />
        <StatCard label={t('workflows.dossier.revisions')} value={revisions.length.toLocaleString(locale)} hint={definition.currentPublishedRevisionId ? interpolateOperationsTemplate(t('workflows.dossier.currentRevision'), { number: revisions.find((r) => r.isCurrent)?.revisionNumber.toLocaleString(locale) ?? '—' }) : t('workflows.publish.notPublished')} />
        <StatCard
          label={t('workflows.dossier.runs')}
          value={instanceSummary.total.toLocaleString(locale)}
          hint={interpolateOperationsTemplate(t('workflows.dossier.activeNow'), { count: instanceSummary.nonTerminal.toLocaleString(locale) })}
        >
          {statusCounts.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {statusCounts.map(([status, count]) => {
                const chipClass = cn('inline-flex min-h-6 items-center gap-1.5 rounded border px-1.5 text-xs font-semibold', workflowStatusToneClass(status));
                const content = <>{workflowStatusLabel(t, status)} <span>{count.toLocaleString(locale)}</span></>;
                return EXECUTION_INSTANCE_STATUSES.has(status as WorkflowExecutionInstanceStatus) ? (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={instanceStatusFilter === status}
                    onClick={() => setInstanceStatusFilter((current) => (current === status ? TOOLBAR_FILTER_RADIO_ALL_VALUE : status as WorkflowExecutionInstanceStatus))}
                    className={cn(chipClass, instanceStatusFilter === status && 'ring-2 ring-slate-400 ring-offset-1')}
                  >
                    {content}
                  </button>
                ) : <span key={status} className={chipClass}>{content}</span>;
              })}
            </div>
          ) : null}
        </StatCard>
      </section>

      <section className="grid gap-2 sm:grid-cols-2">
        <div className={cn('rounded-lg border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
          <SectionTitle>{t('workflows.dossier.identity')}</SectionTitle>
          <dl className={cn('mt-2 space-y-1 text-xs', TEXT_DEFAULT_CLASS)}>
            <div className="flex gap-2"><dt className={cn('w-24 shrink-0 font-semibold', TEXT_MUTED_CLASS)}>{t('workflows.dossier.scope')}</dt><dd className="font-mono"><bdi>{definition.scopeKey}</bdi></dd></div>
            <div className="flex gap-2"><dt className={cn('w-24 shrink-0 font-semibold', TEXT_MUTED_CLASS)}>{t('columns.common.key')}</dt><dd className="font-mono"><bdi>{definition.key}</bdi></dd></div>
            <div className="flex gap-2"><dt className={cn('w-24 shrink-0 font-semibold', TEXT_MUTED_CLASS)}>{t('columns.common.lifecycle')}</dt><dd><StatusBadge status={definition.lifecycleStatus} /></dd></div>
          </dl>
        </div>
        <div className={cn('rounded-lg border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
          <SectionTitle>{t('workflows.dossier.lineage')}</SectionTitle>
          <dl className={cn('mt-2 space-y-1 text-xs', TEXT_DEFAULT_CLASS)}>
            <div className="flex gap-2"><dt className={cn('w-24 shrink-0 font-semibold', TEXT_MUTED_CLASS)}>{t('workflows.dossier.mode')}</dt><dd>{workflowStatusLabel(t, definition.creationMode)}</dd></div>
            <div className="flex gap-2"><dt className={cn('w-24 shrink-0 font-semibold', TEXT_MUTED_CLASS)}>{t('workflows.dossier.fromDefinition')}</dt><dd>{definition.createdFromDefinitionId ?? '—'}</dd></div>
            <div className="flex gap-2"><dt className={cn('w-24 shrink-0 font-semibold', TEXT_MUTED_CLASS)}>{t('workflows.dossier.fromRevision')}</dt><dd>{definition.createdFromRevisionId ?? '—'}</dd></div>
          </dl>
        </div>
      </section>

      <section>
        <SectionTitle>{t('workflows.dossier.publishedRevisions')}</SectionTitle>
        {revisions.length === 0 ? (
          <p className={cn('mt-2 text-xs', TEXT_MUTED_CLASS)}>{t('workflows.publish.notPublished')}</p>
        ) : (
          <div className={cn('mt-2 overflow-x-auto rounded-lg border', BORDER_DEFAULT_CLASS)}>
            <table className="min-w-full text-start text-xs">
              <thead className={cn('bg-slate-50 text-xs font-semibold', TEXT_MUTED_CLASS)}>
                <tr>
                  <th className="px-3 py-2 text-start">#</th>
                  <th className="px-3 py-2 text-start">{t('workflows.dossier.publication')}</th>
                  <th className="px-3 py-2 text-start">{t('workflows.dossier.binding')}</th>
                  <th className="px-3 py-2 text-start">{t('workflows.dossier.draft')}</th>
                  <th className="px-3 py-2 text-start">{t('workflows.footer.publishedAt')}</th>
                  <th className="px-3 py-2 text-start">{t('workflows.footer.publishedBy')}</th>
                  <th className="px-3 py-2 text-start">{t('workflows.dossier.runs')}</th>
                  <th className="px-3 py-2 text-start">{t('workflows.dossier.current')}</th>
                </tr>
              </thead>
              <tbody>
                {revisions.map((revision) => (
                  <tr key={revision.id} className={cn('border-t', BORDER_SUBTLE_CLASS)}>
                    <td className="px-3 py-2 font-semibold">{revision.revisionNumber.toLocaleString(locale)}</td>
                    <td className="px-3 py-2"><StatusBadge status={revision.publicationStatus} /></td>
                    <td className="px-3 py-2"><StatusBadge status={revision.bindingStatus} /></td>
                    <td className="px-3 py-2">{revision.sourceDraftVersion.toLocaleString(locale)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{formatWorkflowAuditDateTime(revision.publishedAt, locale)}</td>
                    <td className="px-3 py-2"><bdi>{formatWorkflowAuditActor(revision.publishedBy)}</bdi></td>
                    <td className="px-3 py-2 font-semibold">{revision.instanceCount.toLocaleString(locale)}</td>
                    <td className="px-3 py-2">{revision.isCurrent ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-label={t('workflows.dossier.current')} /> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DossierExecutionInstancesSection
        instances={instances}
        workflowDefinitionKey={definition.key}
        statusFilter={instanceStatusFilter}
        onStatusFilterChange={setInstanceStatusFilter}
        onInspect={onInspectInstance}
        onInstancesMutated={onInstancesMutated}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <section>
          <SectionTitle>{t('workflows.dossier.simulations')}</SectionTitle>
          {simulations.length === 0 ? (
            <p className={cn('mt-2 text-xs', TEXT_MUTED_CLASS)}>{t('workflows.dossier.noSimulations')}</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {simulations.map((run) => (
                <li key={run.id} className={cn('rounded border px-2 py-1.5 text-xs', BORDER_DEFAULT_CLASS)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold">#{run.id}</span>
                    <StatusBadge status={run.status} />
                  </div>
                  <div className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}>
                    {workflowStatusLabel(t, run.mode)}
                    {run.sourceDraftVersion ? ` · ${interpolateOperationsTemplate(t('workflows.publish.draftVersion'), { version: run.sourceDraftVersion.toLocaleString(locale) })}` : ''}
                    {run.sourceRevisionId ? ` · ${interpolateOperationsTemplate(t('workflows.dossier.revisionId'), { id: run.sourceRevisionId })}` : ''}
                  </div>
                  <div className={cn('text-xs', TEXT_MUTED_CLASS)}>{formatWorkflowAuditDateTime(run.createdAt, locale)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <SectionTitle>{t('workflows.dossier.validations')}</SectionTitle>
          {validationReports.length === 0 ? (
            <p className={cn('mt-2 text-xs', TEXT_MUTED_CLASS)}>{t('workflows.dossier.noValidations')}</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {validationReports.map((report) => (
                <li key={report.id} className={cn('rounded border px-2 py-1.5 text-xs', BORDER_DEFAULT_CLASS)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{interpolateOperationsTemplate(t('workflows.publish.draftVersion'), { version: report.draftVersion.toLocaleString(locale) })}</span>
                    <StatusBadge status={report.status} />
                  </div>
                  <div className={cn('mt-0.5 text-xs', TEXT_MUTED_CLASS)}>
                    {report.validatorVersion}
                    {report.revisionId ? ` · ${interpolateOperationsTemplate(t('workflows.dossier.revisionId'), { id: report.revisionId })}` : ''}
                    {report.issueCount > 0 ? ` · ${interpolateOperationsTemplate(t('workflows.dossier.issues'), { count: report.issueCount.toLocaleString(locale) })}` : ''}
                  </div>
                  <div className={cn('text-xs', TEXT_MUTED_CLASS)}>{formatWorkflowAuditDateTime(report.createdAt, locale)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export const WorkflowDossierDialog: React.FC<{
  definitionId: number;
  workflowKey: string;
  open: boolean;
  onClose: () => void;
}> = ({ definitionId, workflowKey, open, onClose }) => {
  const t = useOptionalCultureT();
  const refreshLabel = t('actions.refresh');
  const title = t(WORKFLOW_DOSSIER_VIEW_TITLE_KEY);
  const [dossier, setDossier] = useState<WorkflowDefinitionDossier | null>(null);
  const [inspectTarget, setInspectTarget] = useState<WorkflowInstanceInspectTarget | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const result = await workflowsApi.getDossier(definitionId);
      setDossier(result.dossier);
    } catch {
      setDossier(null);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [definitionId]);

  useEffect(() => {
    if (!open) {
      setInspectTarget(null);
      return;
    }
    void load();
  }, [load, open]);

  if (!open) {
    return null;
  }

  return (
    <CreateEditModalShell
      size="maximized"
      shellClassName={loadFailed ? CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS : undefined}
      title={(
        <span className="inline-flex items-center gap-2">
          <WorkflowDossierIcon className="text-violet-600" />
          {title}
        </span>
      )}
      ariaLabel={title}
      subtitle={inspectTarget
        ? <span className={cn('text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{interpolateOperationsTemplate(t('workflows.dossier.runNumber'), { id: inspectTarget.id })}</span>
        : <bdi className={cn('font-mono text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{workflowKey}</bdi>}
      onClose={onClose}
      onBackdropClick={onClose}
      gradient={!inspectTarget}
      bodyOuterClassName={inspectTarget ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : undefined}
      bodyClassName={inspectTarget ? 'flex min-h-0 flex-1 flex-col overflow-hidden p-0' : undefined}
      headerExtra={(
        <AppButton
          size="icon-sm"
          intent="utility"
          aria-label={refreshLabel}
          title={refreshLabel}
          onClick={() => { void load(); }}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </AppButton>
      )}
    >
      {loading && !dossier ? (
        <p role="status" className={cn('flex h-48 items-center justify-center gap-2 text-sm', TEXT_MUTED_CLASS)}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          {t('workflows.dossier.loading')}
        </p>
      ) : loadFailed ? (
        <QueryErrorPanel message={t('workflows.dossier.loadFailed')} onRetry={() => { void load(); }} isRetrying={loading} />
      ) : inspectTarget ? (
        <WorkflowInstanceInspectPanel
          instance={inspectTarget}
          onBack={() => setInspectTarget(null)}
          onInstanceMutated={() => { void load(); }}
        />
      ) : dossier ? (
        <DossierBody dossier={dossier} onInspectInstance={setInspectTarget} onInstancesMutated={() => { void load(); }} />
      ) : null}
    </CreateEditModalShell>
  );
};
