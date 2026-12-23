import React from 'react';
import { Bot, CalendarClock, Coins, Gauge, ListChecks, OctagonX, Plus, Settings2, Users } from 'lucide-react';
import { BaseTreeGrid } from '../../../../components/ui/BaseTreeGrid';
import { formatQueryError } from '../../../../shared/api/client';
import {
  AppButton,
  AppToast,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  QueryErrorPanel,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  ToolbarFilterCheckbox,
  ListPageToolbarFrame,
} from '../../../../shared/ui';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { AiChatPreferencesModal } from './AiChatPreferencesModal';
import { AiAgentPreferencesModal } from './AiAgentPreferencesModal';
import { AiProviderDeleteModal } from './AiProviderDeleteModal';
import { AiModelDeleteModal } from './AiModelDeleteModal';
import { AiModelFormModal } from './AiModelFormModal';
import { AiProviderFormModal } from './AiProviderFormModal';
import { AiAgentRunsModal } from './AiAgentRunsModal';
import { AiAgentsModal } from './AiAgentsModal';
import { AiBackgroundWorkModal } from './AiBackgroundWorkModal';
import { AiBudgetsModal } from './AiBudgetsModal';
import { AiEmergencyStopModal } from './AiEmergencyStopModal';
import { AiCostDashboardModal } from './AiCostDashboardModal';
import { DEFAULT_AI_COST_CURRENCY } from '../../../../shared/api/contracts/ai/aiCost';
import type { AiModelsTreeRow } from './aiModelsTree';
import type { AiModelsSectionModel } from './useAiModelsSection';
import { getSettingsTypography } from '../../settingsSectionTypography';
import { ListPageToolbarScrollRoot } from '../../../../shared/ui/list-page/listPageToolbarChrome';
import { cn } from '../../../../lib/utils';

type AiModelsSectionProps = {
  page: AiModelsSectionModel;
};

export const AiModelsSection: React.FC<AiModelsSectionProps> = ({ page }) => {
  const t = useSettingsFormT();
  const typo = getSettingsTypography('ai-models');
  // #31 decision 28 — cost dashboard and budgets open as dialogs over the models list.
  const [showCost, setShowCost] = React.useState(false);
  const [showBudgets, setShowBudgets] = React.useState(false);
  const [showAgents, setShowAgents] = React.useState(false);
  const [showBackgroundWork, setShowBackgroundWork] = React.useState(false);
  const [showRuns, setShowRuns] = React.useState(false);
  const [showStops, setShowStops] = React.useState(false);
  const costCurrency = page.settingsQuery.data?.models.find((model) => model.pricing?.currency)?.pricing?.currency
    ?? DEFAULT_AI_COST_CURRENCY;

  return (
    <div className="flex h-full w-full min-h-0 flex-col bg-slate-50 font-sans">
      <ListPageToolbarFrame>

        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <ToolbarSearchInput
            value={page.searchInput}
            onChange={page.setSearchInput}
            placeholder={t('settings.ai.filterPlaceholder')}
          />
          <ToolbarFilterCheckbox
            id="ai-models-filter-enabled-only"
            checked={page.showEnabledOnly}
            onChange={page.setShowEnabledOnly}
          >
            {t('settings.ui.enabledOnly')}
          </ToolbarFilterCheckbox>
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <AppButton intent="utility" size="sm" onClick={() => setShowCost(true)}>
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
            {t('settings.ai.cost')}
          </AppButton>
          <AppButton intent="utility" size="sm" onClick={() => setShowBudgets(true)}>
            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
            {t('settings.ai.budgets')}
          </AppButton>
          <AppButton intent="utility" size="sm" onClick={() => setShowAgents(true)}>
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {t('settings.ai.agents')}
          </AppButton>
          <AppButton intent="utility" size="sm" onClick={() => setShowRuns(true)}>
            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
            {t('settings.ai.runs')}
          </AppButton>
          <AppButton intent="utility" size="sm" onClick={() => setShowBackgroundWork(true)}>
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('settings.ai.backgroundWork')}
          </AppButton>
          <AppButton intent="utility" size="sm" onClick={() => setShowStops(true)}>
            <OctagonX className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
            {t('settings.ai.stops')}
          </AppButton>
          <AppButton intent="utility" size="sm" onClick={page.openAgentPreferencesModal}>
            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            {t('settings.ai.agentContext')}
          </AppButton>
          <AppButton intent="utility" size="sm" onClick={page.openPreferencesModal}>
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('settings.ai.preferences')}
          </AppButton>
          <ToolbarActionGroupWithRefresh
            onRefresh={() => { void page.settingsQuery.refetch(); }}
            isRefreshing={page.settingsQuery.isFetching && !page.settingsQuery.isLoading}
            actions={[
              {
                id: 'create-ai-provider',
                label: t('settings.ai.addProvider'),
                icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'create',
                onClick: page.openCreateProviderModal,
              },
              {
                id: 'create-ai-model',
                label: t('settings.ui.create'),
                icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'create',
                priority: 'always',
                onClick: page.openCreateModal,
              },
            ]}
          />
        </div>
      </ListPageToolbarFrame>

      <div className="flex-1 min-h-0">
        {page.settingsQuery.isLoading ? (
          <div className="h-40 flex items-center justify-center">
            <span className={typo.loadingText}>{t('settings.ai.loading')}</span>
          </div>
        ) : page.settingsQuery.isError ? (
          <QueryErrorPanel
            message={t('settings.ai.loadError')}
            detail={formatQueryError(page.settingsQuery.error, t('settings.ai.loadError'))}
            onRetry={() => void page.settingsQuery.refetch()}
            isRetrying={page.settingsQuery.isFetching}
          />
        ) : page.treeRows.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-3 px-4 text-center">
            <span className={typo.loadingText}>{t('settings.ai.emptyProvidersHint')}</span>
            <AppButton intent="create" size="sm" onClick={page.openCreateProviderModal}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t('settings.ai.addProvider')}
            </AppButton>
          </div>
        ) : (
          <div className="h-full min-h-0">
            <BaseTreeGrid<AiModelsTreeRow>
              rows={page.treeRows}
              onScroll={page.handleTreeScroll}
              expandedById={page.expandedById}
              loadingByParent={{}}
              moveDisabled
              showIdColumn={false}
              nodeColumnHeader={t('settings.ai.modelColumn')}
              nodeColumnWidth={380}
              rowClassName={(row) => (row.kind === 'provider' ? 'font-semibold' : '')}
              onToggleExpand={page.toggleExpand}
              onRowClick={page.handleTreeRowClick}
              isRowClickable={page.isTreeRowClickable}
              onMove={async () => {}}
              getNodeLabel={page.getNodeLabel}
              columns={page.treeColumns}
            />
          </div>
        )}
      </div>

      <AiChatPreferencesModal
        open={page.showPreferencesModal}
        draft={page.preferencesDraft}
        isSaving={page.isSavingPreferences}
        settingsReady={page.settingsReady}
        formError={page.preferencesError}
        onClose={() => page.setShowPreferencesModal(false)}
        onSubmit={() => { void page.handleSavePreferences(); }}
        onDraftChange={page.setPreferencesDraft}
      />

      <AiAgentPreferencesModal
        open={page.showAgentPreferencesModal}
        draft={page.agentPreferencesDraft}
        localModelOptions={page.localChatModelOptions}
        agentModelOptions={page.agentModelOptions}
        isSaving={page.isSavingAgentPreferences}
        settingsReady={page.settingsReady}
        formError={page.agentPreferencesError}
        onClose={() => page.setShowAgentPreferencesModal(false)}
        onSubmit={() => { void page.handleSaveAgentPreferences(); }}
        onDraftChange={page.setAgentPreferencesDraft}
      />

      <AiModelFormModal
        open={page.showModelModal}
        mode={page.modelModalMode}
        form={page.modelForm}
        configuredProviderKinds={page.configuredProviderKinds}
        providerBaseUrl={page.modelProviderBaseUrl}
        formError={page.modelFormError}
        formErrorField={page.modelFormErrorField}
        isSaving={page.isSavingModel}
        onClose={() => page.setShowModelModal(false)}
        onSubmit={() => { void page.handleSaveModel(); }}
        onFormChange={page.setModelForm}
      />

      <AiProviderFormModal
        open={page.showProviderModal}
        mode={page.providerModalMode}
        form={page.providerForm}
        configuredProviderKinds={page.configuredProviderKinds}
        hasStoredApiKey={page.providerHasStoredApiKey}
        formError={page.providerFormError}
        isSaving={page.isSavingProvider}
        onClose={() => page.setShowProviderModal(false)}
        onSubmit={() => { void page.handleSaveProvider(); }}
        onFormChange={page.setProviderForm}
      />

      <AiModelDeleteModal
        model={page.deleteTarget}
        deleteError={page.deleteError}
        isDeleting={page.isDeletingModel}
        onCancel={() => page.setDeleteTarget(null)}
        onConfirm={() => { void page.confirmDelete(); }}
      />

      <AiProviderDeleteModal
        target={page.deleteProviderTarget}
        deleteError={page.deleteProviderError}
        isDeleting={page.isDeletingProvider}
        onCancel={() => page.setDeleteProviderTarget(null)}
        onConfirm={() => { void page.confirmDeleteProvider(); }}
      />

      <AiAgentsModal
        open={showAgents}
        models={page.settingsQuery.data?.models ?? []}
        onClose={() => setShowAgents(false)}
      />

      <AiAgentRunsModal open={showRuns} onClose={() => setShowRuns(false)} />
      <AiBackgroundWorkModal open={showBackgroundWork} onClose={() => setShowBackgroundWork(false)} />
      <AiEmergencyStopModal open={showStops} onClose={() => setShowStops(false)} />

      <AiCostDashboardModal open={showCost} onClose={() => setShowCost(false)} />

      <AiBudgetsModal
        open={showBudgets}
        currency={costCurrency}
        onClose={() => setShowBudgets(false)}
        onSaved={() => setShowBudgets(false)}
      />

      {page.toast ? <AppToast type={page.toast.type} text={page.toast.text} /> : null}
    </div>
  );
};
