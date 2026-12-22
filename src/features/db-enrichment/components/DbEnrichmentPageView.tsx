import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, ClipboardCheck, History, LayoutDashboard, Library, ListTree, MessageCircleQuestion, Settings2, Sparkles } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import { useDataSourcesQuery } from '../../../shared/api/queries/data-sources';
import { dbEnrichmentQueryKeys } from '../../../shared/api/queries/dbEnrichment';
import {
  ListPageShell,
  ListPageToolbarFrame,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  QueryErrorPanel,
  SectionEmptyState,
  TEXT_SUBTLE_CLASS,
  TYPE_BODY_CLASS,
  ToolbarActionGroupWithRefresh,
  UiTabs,
} from '../../../shared/ui';
import { DataSourceConnectionSelect } from '../../../shared/data-sources/DataSourceConnectionSelect';
import { useCultureT } from '../../../core/culture/CultureContext';
import { DataEnrichmentModal } from './DataEnrichmentModal';
import { DataEnrichmentQuestionsPanel } from './DataEnrichmentQuestionsPanel';
import { DataSourceConfidenceGuideModal } from './DataSourceConfidenceGuideModal';
import { GenerateDocumentationModal } from './GenerateDocumentationModal';
import { DbEnrichmentExplorerTab } from './DbEnrichmentExplorerTab';
import { DbEnrichmentOrganizeTab } from './DbEnrichmentOrganizeTab';
import { DbEnrichmentOverviewTab } from './DbEnrichmentOverviewTab';
import { DbEnrichmentReviewTab } from './DbEnrichmentReviewTab';
import { DbEnrichmentRunsTab } from './DbEnrichmentRunsTab';
import { DbEnrichmentSettingsModal } from './DbEnrichmentSettingsModal';

type DbEnrichmentTab = 'overview' | 'review' | 'runs' | 'explorer' | 'organize';

function resolveDefaultDataSourceId(items: DataSourceRecord[], current: string): string {
  const trimmed = current.trim();
  if (trimmed && items.some((item) => item.id === trimmed)) {
    return trimmed;
  }
  const fallback = items.find((item) => item.isDefault) ?? items[0];
  return fallback?.id ?? '';
}

/** Standalone DB Enrichment page: one selected connection with toolbar actions and enrichment state. */
export const DbEnrichmentPageView: React.FC = () => {
  const t = useCultureT();
  const queryClient = useQueryClient();
  const listQuery = useDataSourcesQuery();
  const items = listQuery.data?.items ?? [];
  const listError = listQuery.data?.error ?? (listQuery.error instanceof Error ? listQuery.error.message : null);

  const [selectedDataSourceId, setSelectedDataSourceId] = useState('');
  const [enrichOpen, setEnrichOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [confidenceOpen, setConfidenceOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DbEnrichmentTab>('overview');

  useEffect(() => {
    if (items.length === 0) {
      return;
    }
    setSelectedDataSourceId((prev) => resolveDefaultDataSourceId(items, prev));
  }, [items]);

  const selectedDataSource = useMemo(
    () => items.find((item) => item.id === selectedDataSourceId) ?? null,
    [items, selectedDataSourceId],
  );

  const handleRefresh = () => {
    void listQuery.refetch();
    if (selectedDataSourceId) {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.all });
    }
  };

  if (questionsOpen && selectedDataSource) {
    return (
      <ListPageShell data-testid="db-enrichment-container" data-page="db-enrichment">
        <DataEnrichmentQuestionsPanel
          dataSource={selectedDataSource}
          active
          onBack={() => setQuestionsOpen(false)}
        />
      </ListPageShell>
    );
  }

  let body: React.ReactNode;
  if (listQuery.isLoading) {
    body = (
      <div className={`flex h-40 items-center justify-center ${TYPE_BODY_CLASS} ${TEXT_SUBTLE_CLASS}`}>
        {t('dbEnrichment.page.loading')}
      </div>
    );
  } else if (listError) {
    body = (
      <QueryErrorPanel
        message={t('dbEnrichment.page.loadFailed')}
        detail={listError}
        onRetry={() => void listQuery.refetch()}
        isRetrying={listQuery.isFetching}
      />
    );
  } else if (items.length === 0) {
    body = <SectionEmptyState>{t('dbEnrichment.page.empty')}</SectionEmptyState>;
  } else if (!selectedDataSource) {
    body = <SectionEmptyState>{t('dbEnrichment.page.selectConnection')}</SectionEmptyState>;
  } else {
    body = (
      <UiTabs
        variant="line"
        panelLifecycle="lazy-keep"
        className="flex h-full min-h-0 flex-col"
        selectedKey={activeTab}
        onSelectionChange={(key) => setActiveTab(key as DbEnrichmentTab)}
        ariaLabel={t('dbEnrichment.tab.aria')}
        items={[
          {
            id: 'overview',
            label: t('dbEnrichment.tab.overview'),
            icon: LayoutDashboard,
            content: (
              <div className="pt-4">
                <DbEnrichmentOverviewTab
                  dataSource={selectedDataSource}
                  onOpenConfidence={() => setConfidenceOpen(true)}
                  onOpenQuestions={() => setActiveTab('review')}
                />
              </div>
            ),
          },
          {
            id: 'review',
            label: t('dbEnrichment.tab.review'),
            icon: ClipboardCheck,
            content: <div className="flex h-full min-h-0 flex-col pt-4"><DbEnrichmentReviewTab dataSource={selectedDataSource} /></div>,
          },
          {
            id: 'runs',
            label: t('dbEnrichment.tab.runs'),
            icon: History,
            content: <div className="flex h-full min-h-0 flex-col pt-4"><DbEnrichmentRunsTab dataSource={selectedDataSource} /></div>,
          },
          {
            id: 'explorer',
            label: t('dbEnrichment.tab.explorer'),
            icon: ListTree,
            content: <div className="flex h-full min-h-0 flex-col pt-4"><DbEnrichmentExplorerTab dataSource={selectedDataSource} /></div>,
          },
          {
            id: 'organize',
            label: t('dbEnrichment.tab.organize'),
            icon: Library,
            content: (
              <div className="flex h-full min-h-0 flex-col pt-4">
                <DbEnrichmentOrganizeTab dataSource={selectedDataSource} onOpenDocumentation={() => setDocsOpen(true)} />
              </div>
            ),
          },
        ]}
      />
    );
  }

  const actionsDisabled = !selectedDataSource;

  return (
    <ListPageShell data-testid="db-enrichment-container" data-page="db-enrichment">
      <ListPageToolbarFrame>
        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <div className="w-full min-w-0 sm:w-56">
            <DataSourceConnectionSelect
              size="sm"
              value={selectedDataSourceId}
              onChange={setSelectedDataSourceId}
              dataSources={items}
              disabled={listQuery.isLoading || items.length === 0}
              ariaLabel={t('dbEnrichment.page.connectionAria')}
            />
          </div>
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh
            ariaLabel={t('dbEnrichment.tab.aria')}
            onRefresh={handleRefresh}
            isRefreshing={listQuery.isFetching}
            actions={[
              {
                id: 'enrich',
                label: t('dbEnrichment.card.enrich'),
                icon: <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'primary',
                priority: 'always',
                disabled: actionsDisabled,
                title: t('dbEnrichment.card.enrichAria'),
                onClick: () => setEnrichOpen(true),
              },
              {
                id: 'questions',
                label: t('dbEnrichment.card.questions'),
                icon: <MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'secondary',
                priority: 'high',
                disabled: actionsDisabled,
                title: t('dbEnrichment.openQuestions'),
                onClick: () => setQuestionsOpen(true),
              },
              {
                id: 'docs',
                label: t('dbEnrichment.card.docs'),
                icon: <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'secondary',
                priority: 'high',
                disabled: actionsDisabled,
                title: t('dbEnrichment.card.docsAria'),
                onClick: () => setDocsOpen(true),
              },
              {
                id: 'settings',
                label: t('dbEnrichment.settings.open'),
                icon: <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'secondary',
                priority: 'low',
                iconOnly: 'settings',
                disabled: actionsDisabled,
                title: t('dbEnrichment.settings.open'),
                onClick: () => setSettingsOpen(true),
              },
            ]}
          />
        </div>
      </ListPageToolbarFrame>

      <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">{body}</div>

      <DataEnrichmentModal
        dataSource={enrichOpen ? selectedDataSource : null}
        onClose={() => setEnrichOpen(false)}
        onOpenQuestions={() => {
          setEnrichOpen(false);
          setActiveTab('review');
        }}
      />
      <GenerateDocumentationModal
        dataSource={docsOpen ? selectedDataSource : null}
        onClose={() => setDocsOpen(false)}
      />
      <DbEnrichmentSettingsModal
        dataSource={settingsOpen ? selectedDataSource : null}
        onClose={() => setSettingsOpen(false)}
      />
      <DataSourceConfidenceGuideModal
        dataSource={confidenceOpen ? selectedDataSource : null}
        onClose={() => setConfidenceOpen(false)}
        onOpenQuestions={() => {
          setConfidenceOpen(false);
          setActiveTab('review');
        }}
      />
    </ListPageShell>
  );
};