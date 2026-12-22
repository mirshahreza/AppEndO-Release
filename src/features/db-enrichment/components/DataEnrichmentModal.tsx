import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, PlayCircle, Sparkles, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiSelect,
  showAppFeedbackToast,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  TYPE_CAPTION_CLASS,
  TYPE_EYEBROW_CLASS,
  TYPE_IDENTIFIER_CLASS,
} from '../../../shared/ui';
import { useAiSettingsQuery, useAvailableAiModelsQuery } from '../../../shared/api/queries/aiModels';
import { isAiGloballyEnabled } from '../../../shared/lib/aiAccess';
import { isAiModelChatCapable } from '../../../shared/api/contracts/ai/constants';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  dbEnrichmentQueryKeys,
  formatDbEnrichmentError,
  useDbEnrichmentEstimateQuery,
  useDbEnrichmentRunsQuery,
  useDbEnrichmentSettingsQuery,
  useResumeDbEnrichmentRunMutation,
  useTriggerDbEnrichmentMutation,
} from '../../../shared/api/queries/dbEnrichment';
import type { DbEnrichmentRunLimits, DbEnrichmentRunMode } from '../../../shared/api/contracts/db-enrichment';
import { useDataSourceEnrichmentStats } from '../hooks/useDataSourceEnrichmentStats';
import { PAUSE_REASON_LABEL_KEY } from '../utils/dbEnrichmentLabels';
import { DbEnrichmentEstimatePanel } from './DbEnrichmentEstimatePanel';
import { DbEnrichmentLimitFields } from './DbEnrichmentLimitFields';
import { DbEnrichmentStopRunButton } from './DbEnrichmentStopRunButton';

/** The model select's value for routing between the allowed models, cheapest first. */
/** The select's value for routing between the allowed models; a select treats an empty value as no choice. */
const AUTO_MODEL = '__auto__';
const NO_LIMITS: DbEnrichmentRunLimits = { maxTokens: null, maxCost: null, maxMinutes: null };

type DataEnrichmentModalProps = {
  dataSource: DataSourceRecord | null;
  onClose: () => void;
  onOpenQuestions: () => void;
};

const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

const formatLogTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

export const DataEnrichmentModal: React.FC<DataEnrichmentModalProps> = ({
  dataSource,
  onClose,
  onOpenQuestions,
}) => {
  const t = useCultureT();
  const dataSourceId = dataSource?.id ?? '';
  const open = Boolean(dataSource);
  const queryClient = useQueryClient();
  const logEndRef = useRef<HTMLDivElement>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [awaitingNewRun, setAwaitingNewRun] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [mode, setMode] = useState<DbEnrichmentRunMode>('incremental');
  const [limits, setLimits] = useState<DbEnrichmentRunLimits | null>(null);

  const aiSettingsQuery = useAiSettingsQuery({ enabled: open });
  const modelsQuery = useAvailableAiModelsQuery(open);
  const settingsQuery = useDbEnrichmentSettingsQuery(dataSourceId, { enabled: open });
  const allowedModelIds = settingsQuery.data?.allowedModelIds;
  // #112 — only the models this data source allows (none listed = every chat model).
  const chatModels = useMemo(
    () => (modelsQuery.data?.models ?? []).filter((model) => (
      isAiModelChatCapable(model) && (!allowedModelIds?.length || allowedModelIds.includes(model.id))
    )),
    [allowedModelIds, modelsQuery.data?.models],
  );
  const aiEnabled = isAiGloballyEnabled(aiSettingsQuery.data?.enabled);
  const hasChatModel = chatModels.length > 0;
  const canEnrich = aiEnabled && hasChatModel;
  // Without a usable model a run still reads the structure and profiles the data.
  const structureOnly = !canEnrich;
  // #112 Phase 2 — with routing on and a choice of models, "automatic" climbs them cheapest first.
  const autoAvailable = settingsQuery.data?.routing.strategy === 'cheapest-first' && chatModels.length > 1;
  const runLimits = limits ?? settingsQuery.data?.limits ?? NO_LIMITS;
  const modelForRun = structureOnly || !selectedModelId || selectedModelId === AUTO_MODEL ? undefined : selectedModelId;

  const runsQuery = useDbEnrichmentRunsQuery(dataSourceId, {
    enabled: open,
    refetchInterval: (query) => {
      const latest = query.state.data?.[0];
      return latest && (latest.status === 'pending' || latest.status === 'running') ? 1000 : false;
    },
  });
  const latestRun = runsQuery.data?.[0];
  const isRunActive = latestRun?.status === 'pending' || latestRun?.status === 'running';
  const stats = useDataSourceEnrichmentStats(dataSourceId, { enabled: open });
  const triggerMutation = useTriggerDbEnrichmentMutation();
  const resumeMutation = useResumeDbEnrichmentRunMutation(dataSourceId);
  const estimateQuery = useDbEnrichmentEstimateQuery(
    { dataSourceId, scope: 'FULL', mode, ...(modelForRun ? { modelId: modelForRun } : {}) },
    { enabled: open && !sessionActive && settingsQuery.isSuccess && selectedModelId !== null },
  );
  const hasStats = stats.isReady && stats.itemsTotal > 0;
  const progressLog = awaitingNewRun ? [] : (latestRun?.progressLog ?? []);
  const runPaused = latestRun?.status === 'paused';
  const runFinished = latestRun?.status === 'completed' || latestRun?.status === 'failed' || latestRun?.status === 'cancelled' || runPaused;
  const showQuestionsButton = sessionActive && !isRunActive && runFinished;
  const canResume = runPaused && !latestRun?.resumedByRunId;

  useEffect(() => {
    setSessionActive(false);
    setAwaitingNewRun(false);
    setSelectedModelId(null);
    setMode('incremental');
    setLimits(null);
  }, [dataSourceId]);

  useEffect(() => {
    // The first choice waits for the settings: with routing on it is "automatic".
    if (!open || !settingsQuery.isSuccess || chatModels.length === 0) {
      return;
    }
    if (selectedModelId === AUTO_MODEL && autoAvailable) {
      return;
    }
    if (selectedModelId === null && autoAvailable) {
      setSelectedModelId(AUTO_MODEL);
      return;
    }
    // A model the allow list no longer covers is replaced too.
    if (selectedModelId && selectedModelId !== AUTO_MODEL && chatModels.some((model) => model.id === selectedModelId)) {
      return;
    }
    const preferred = modelsQuery.data?.defaultModelId;
    const next = (preferred && chatModels.some((model) => model.id === preferred)
      ? preferred
      : chatModels.find((model) => model.isDefault)?.id)
      ?? chatModels[0].id;
    setSelectedModelId(next);
  }, [autoAvailable, chatModels, modelsQuery.data?.defaultModelId, open, selectedModelId, settingsQuery.isSuccess]);

  useEffect(() => {
    if (isRunActive) {
      setSessionActive(true);
      setAwaitingNewRun(false);
    }
  }, [isRunActive]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'end' });
  }, [progressLog.length]);

  useEffect(() => {
    if (!dataSourceId) {
      return;
    }
    if (latestRun?.status !== 'completed' && latestRun?.status !== 'failed' && latestRun?.status !== 'paused') {
      return;
    }
    void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.metrics(dataSourceId) });
    void queryClient.invalidateQueries({ queryKey: [...dbEnrichmentQueryKeys.all, 'questions', dataSourceId] });
  }, [dataSourceId, latestRun?.status, queryClient]);

  if (!open || !dataSource) {
    return null;
  }

  const handleRun = () => {
    setSessionActive(true);
    setAwaitingNewRun(true);
    triggerMutation.mutate({
      dataSourceId,
      scope: 'FULL',
      mode,
      modelId: modelForRun,
      limits: runLimits,
    }, {
      onError: (error) => {
        setSessionActive(false);
        setAwaitingNewRun(false);
        showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' });
      },
    });
  };

  const handleResume = () => {
    if (!latestRun) return;
    setAwaitingNewRun(true);
    resumeMutation.mutate(latestRun.id, {
      onError: (error) => {
        setAwaitingNewRun(false);
        showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' });
      },
    });
  };

  return (
    <CreateEditModalShell
      size="maximized"
      title={(
        <span className="truncate">{t('dbEnrichment.enrich.title').replace('{name}', dataSource.name)}</span>
      )}
      ariaLabel={t('dbEnrichment.enrich.title').replace('{name}', dataSource.name)}
      gradient={false}
      onClose={onClose}
      onBackdropClick={onClose}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      metaBandClassName="py-2.5"
      footer={!sessionActive ? (
        <>
          <span className="flex-1" />
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('dbEnrichment.questions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={triggerMutation.isPending || (!structureOnly && selectedModelId === null)}
            onClick={handleRun}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {structureOnly ? t('dbEnrichment.enrich.startStructureOnly') : t('dbEnrichment.enrich.start')}
          </AppButton>
        </>
      ) : undefined}
      metaBand={(
        <div className="grid w-full min-w-0 flex-1 grid-cols-3 gap-3">
          <div className="min-w-0">
            <p className={`${TYPE_EYEBROW_CLASS} text-violet-700`}>{t('dbEnrichment.enrich.coverage')}</p>
            <p className={`truncate text-sm font-semibold ${TEXT_STRONG_CLASS}`}>
              {hasStats ? formatPercent(stats.coverage) : '—'}
            </p>
            <p className={`truncate ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>
              {hasStats ? t('dbEnrichment.enrich.items').replace('{described}', String(stats.itemsDescribed)).replace('{total}', String(stats.itemsTotal)) : ''}
            </p>
          </div>
          <div className="min-w-0">
            <p className={`${TYPE_EYEBROW_CLASS} text-emerald-700`}>{t('dbEnrichment.enrich.confidence')}</p>
            <p className={`truncate text-sm font-semibold ${TEXT_STRONG_CLASS}`}>
              {stats.confidence !== null ? formatPercent(stats.confidence) : '—'}
            </p>
            <p className={`truncate ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>
              {stats.verified > 0 ? t('dbEnrichment.enrich.humanVerified').replace('{value}', formatPercent(stats.verified)) : ''}
            </p>
          </div>
          <button
            type="button"
            className="min-w-0 rounded-sm text-start hover:bg-amber-50/60"
            onClick={onOpenQuestions}
            aria-label={t('dbEnrichment.openQuestions')}
          >
            <p className={`${TYPE_EYEBROW_CLASS} text-amber-700`}>{t('dbEnrichment.openQuestions')}</p>
            <p className={`truncate text-sm font-semibold ${TEXT_STRONG_CLASS}`}>
              {stats.isReady ? stats.openQuestionCount : '—'}
            </p>
            <p className={`truncate ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>
              {hasStats
                ? t('dbEnrichment.enrich.resolvedAmbiguous').replace('{resolved}', String(stats.columnsResolved)).replace('{ambiguous}', String(stats.columnsAmbiguous))
                : ''}
            </p>
          </button>
        </div>
      )}
    >
      {sessionActive ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className={`min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 ${TYPE_IDENTIFIER_CLASS} leading-relaxed`}>
            {progressLog.length === 0 ? (
              <p className="text-slate-400">{t('dbEnrichment.enrich.starting')}</p>
            ) : (
              progressLog.map((entry, index) => (
                <div key={`${entry.at}-${index}`} className="flex gap-2 py-0.5">
                  <span className="shrink-0 text-slate-400">{formatLogTime(entry.at)}</span>
                  <span>{entry.message}</span>
                </div>
              ))
            )}
            {isRunActive ? (
              <p className="mt-1 animate-pulse text-violet-600">{t('dbEnrichment.enrich.working')}</p>
            ) : null}
            {latestRun?.status === 'failed' && latestRun.errorMessage ? (
              <p className="mt-1 text-rose-600">{latestRun.errorMessage}</p>
            ) : null}
            <div ref={logEndRef} />
          </div>
          {isRunActive && latestRun ? (
            <div className="flex shrink-0 justify-start">
              <DbEnrichmentStopRunButton key={latestRun.id} dataSourceId={dataSourceId} runId={latestRun.id} />
            </div>
          ) : null}
          {runPaused && !awaitingNewRun && latestRun?.pauseReason ? (
            <p className="shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="db-enrichment-paused">
              {t('dbEnrichment.enrich.paused').replace('{reason}', t(PAUSE_REASON_LABEL_KEY[latestRun.pauseReason]))}
            </p>
          ) : null}
          {showQuestionsButton ? (
            <div className="flex shrink-0 flex-wrap justify-start gap-2">
              {canResume && !awaitingNewRun ? (
                <AppButton intent="primary" size="sm" disabled={resumeMutation.isPending} onClick={handleResume}>
                  <PlayCircle className="h-3.5 w-3.5" />
                  {t('dbEnrichment.resume')}
                </AppButton>
              ) : null}
              <AppButton
                intent="warning"
                size="sm"
                onClick={onOpenQuestions}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                {t('dbEnrichment.openQuestions')}
              </AppButton>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto py-4 text-center">
          <p className="max-w-xl text-xs text-slate-500">
            {t('dbEnrichment.enrich.intro')}
          </p>
          {!aiEnabled ? (
            <p className="max-w-xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {t('dbEnrichment.enrich.aiDisabled')} {t('dbEnrichment.enrich.structureOnly')}
            </p>
          ) : !hasChatModel ? (
            <p className="max-w-xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {t('dbEnrichment.enrich.noChatModel')} {t('dbEnrichment.enrich.structureOnly')}
            </p>
          ) : null}
          <FormField
            label={t('dbEnrichment.enrich.mode')}
            className="w-full max-w-sm text-start"
            hint={t('dbEnrichment.enrich.modeHint')}
            reserveHintSlot={false}
          >
            <UiSelect
              size="sm"
              value={mode}
              onChange={(event) => setMode(event.target.value as DbEnrichmentRunMode)}
              isDisabled={triggerMutation.isPending}
              ariaLabel={t('dbEnrichment.enrich.mode')}
            >
              <option value="incremental">{t('dbEnrichment.runMode.incremental')}</option>
              <option value="full">{t('dbEnrichment.runMode.full')}</option>
            </UiSelect>
          </FormField>
          {canEnrich ? (
            <FormField
              label={t('dbEnrichment.enrich.model')}
              className="w-full max-w-sm text-start"
              hint={t('dbEnrichment.enrich.modelHint')}
              reserveHintSlot={false}
            >
              <UiSelect
                size="sm"
                value={selectedModelId ?? ''}
                onChange={(event) => setSelectedModelId(event.target.value)}
                isDisabled={modelsQuery.isLoading || chatModels.length === 0 || triggerMutation.isPending}
                ariaLabel={t('dbEnrichment.enrich.modelAria')}
              >
                {autoAvailable ? <option value={AUTO_MODEL}>{t('dbEnrichment.enrich.modelAuto')}</option> : null}
                {chatModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                  </option>
                ))}
              </UiSelect>
            </FormField>
          ) : null}
          {canEnrich ? (
            <>
              <DbEnrichmentEstimatePanel
                estimate={estimateQuery.data}
                isLoading={estimateQuery.isLoading}
                error={estimateQuery.isError ? formatDbEnrichmentError(estimateQuery.error) : null}
              />
              <div className="w-full max-w-sm text-start">
                <p className="text-xs font-semibold text-slate-700">{t('dbEnrichment.limits.title')}</p>
                <p className={`mb-2 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.limits.hint')}</p>
                <DbEnrichmentLimitFields
                  limits={runLimits}
                  onChange={setLimits}
                  currency={estimateQuery.data?.currency}
                  isDisabled={triggerMutation.isPending}
                />
              </div>
            </>
          ) : null}
        </div>
      )}
    </CreateEditModalShell>
  );
};
