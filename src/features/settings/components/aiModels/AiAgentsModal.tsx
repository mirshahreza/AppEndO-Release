import React, { useMemo, useState } from 'react';
import { Pencil, Users } from 'lucide-react';
import { useCultureT } from '../../../../core/culture/CultureContext';
import { isDefaultAgentOverride, type AgentCatalogItem } from '../../../../shared/api/contracts/ai/agentOverride';
import type { AiModelPublicEntry } from '../../../../shared/api/contracts/ai/types';
import { useAiAgentsQuery } from '../../../../shared/api/queries/aiAgents';
import { AppButton, AppTableGrid, QueryErrorPanel, type AppTableGridColumnDef } from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import {
  APP_TABLE_GRID_ACTION_CELL_CLASS,
  APP_TABLE_GRID_ACTION_HEADER_CLASS,
  ICON_ACTION_BUTTON_SM_CLASS,
} from '../../../../shared/ui/surfaceClasses';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS } from '../form/SettingsFormPrimitives';
import { SettingsDialogCancelButton, SettingsDialogTitle, rowActionLabel, settingsDialogCloseProps } from '../form/SettingsDialogParts';
import { AiAgentFormModal } from './AiAgentFormModal';

/**
 * #242 — Settings → AI Models → Agents: the platform's assistants and the agents and skills that
 * packages bring. The admin changes their settings here; the definitions come with code or a package.
 */

type AiAgentsModalProps = {
  open: boolean;
  models: readonly AiModelPublicEntry[];
  onClose: () => void;
};

export const AiAgentsModal: React.FC<AiAgentsModalProps> = ({ open, models, onClose }) => {
  const t = useCultureT();
  const agentsQuery = useAiAgentsQuery({ enabled: open });
  const [editing, setEditing] = useState<AgentCatalogItem | null>(null);

  const columns = useMemo((): AppTableGridColumnDef<AgentCatalogItem>[] => [
    {
      id: 'title',
      card: { role: 'title' },
      label: t('settings.ai.agents.name'),
      cellClassName: 'min-w-0',
      sort: false,
      renderCell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-semibold">{t(row.titleKey)}</div>
          <div dir="ltr" className={cn('truncate text-start text-xs', TEXT_MUTED_CLASS)}>{row.key}</div>
        </div>
      ),
    },
    {
      id: 'kind',
      card: { role: 'meta' },
      label: t('settings.ai.agents.kind'),
      width: 100,
      sort: false,
      renderCell: (row) => t(`settings.ai.agents.kind.${row.targetKind}`),
    },
    {
      id: 'source',
      card: { role: 'meta' },
      label: t('settings.ai.agents.source'),
      width: 150,
      sort: false,
      renderCell: (row) => (row.packageId
        ? <span dir="ltr">{row.packageId}</span>
        : t('settings.ai.agents.source.platform')),
    },
    {
      id: 'state',
      card: { role: 'meta' },
      label: t('settings.ai.agents.state'),
      width: 150,
      sort: false,
      renderCell: (row) => {
        if (!row.override.enabled) return <span className="text-rose-600">{t('settings.ai.agents.state.off')}</span>;
        return (
          <span className="text-emerald-700">
            {t(isDefaultAgentOverride(row.override) ? 'settings.ai.agents.state.on' : 'settings.ai.agents.state.changed')}
          </span>
        );
      },
    },
    {
      id: 'actions',
      label: '',
      width: 44,
      headerClassName: APP_TABLE_GRID_ACTION_HEADER_CLASS,
      cellClassName: APP_TABLE_GRID_ACTION_CELL_CLASS,
      sort: false,
      filter: false,
      renderCell: (row) => (
        <AppButton
          size="icon-sm"
          className={ICON_ACTION_BUTTON_SM_CLASS}
          aria-label={rowActionLabel(t('settings.ai.agents.edit'), t(row.titleKey))}
          title={rowActionLabel(t('settings.ai.agents.edit'), t(row.titleKey))}
          onClick={() => setEditing(row)}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </AppButton>
      ),
    },
  ], [t]);

  if (!open) return null;
  const rows = agentsQuery.data ?? [];

  return (
    <>
      <CreateEditModalShell
        size="3xl"
        title={(
          <SettingsDialogTitle icon={<Users className="h-4 w-4 text-violet-600" />}>
            {t('settings.ai.agents.title')}
          </SettingsDialogTitle>
        )}
        ariaLabel={t('settings.ai.agents.title')}
        {...settingsDialogCloseProps(false, onClose)}
        footer={<SettingsDialogCancelButton onClick={onClose} label={t('actions.close')} />}
      >
        <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
          <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('settings.ai.agents.description')}</p>
          {agentsQuery.isError ? (
            <QueryErrorPanel
              message={t('settings.ai.agents.loadFailed')}
              onRetry={() => void agentsQuery.refetch()}
              isRetrying={agentsQuery.isFetching}
            />
          ) : agentsQuery.isLoading ? (
            <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.agents.loading')}</p>
          ) : (
            <AppTableGrid
              chrome="hero"
              size="xs"
              ariaLabel={t('settings.ai.agents.title')}
              scrollOwner="panel"
              stickyHeader={false}
              columns={columns}
              rows={rows}
              getRowKey={(row) => `${row.targetKind}:${row.key}`}
              getCardRowActions={(row) => [{
                id: 'edit',
                label: t('settings.ai.agents.edit'),
                icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'edit',
                cardLabeled: true,
                onClick: () => setEditing(row as AgentCatalogItem),
              }]}
            />
          )}
        </div>
      </CreateEditModalShell>
      {editing ? (
        <AiAgentFormModal
          key={`${editing.targetKind}:${editing.key}`}
          item={editing}
          models={models}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
};
