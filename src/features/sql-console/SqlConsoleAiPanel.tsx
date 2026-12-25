import React, { useMemo, useRef, useState } from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import { isAiModelChatCapable } from '../../shared/api/contracts/ai/constants';
import { useSaveVerifiedQueryMutation } from '../../shared/api/queries/verifiedQueries';
import { showAppFeedbackToast } from '../../shared/ui/appFeedbackToast';
import { useAvailableAiModelsQuery } from '../../shared/api/queries/aiModels';
import type { ExecuteDataSourceQueryResult } from '../../shared/api/contracts/data-sources/executeQuery';
import { validateExecuteDataSourceSql } from '../../shared/lib/executeDataSourceQuery';
import {
  persistChatAgencyMode,
  readChatAgencyMode,
  UI_CONTEXT_CHAT_AGENCY_MODES,
  UiContextChatPanel,
  type UiContextChatAgencyMode,
  type UiContextChatSendRequest,
  mapUiContextAssistCommandStrings,
  postUiContextAssist,
} from '../../shared/ui';
import { WORKSPACE_SPLIT_PANEL_KEYS } from '../../shared/ui/workspaceSplitStorage';

const MAX_RESULT_PREVIEW_ROWS = 20;
const AGENCY_SURFACE = 'sql-console';

const formatResultPreview = (sql: string, result: ExecuteDataSourceQueryResult | null): string => {
  if (!result) {
    return '';
  }
  const rows = Array.isArray(result.data) ? result.data.slice(0, MAX_RESULT_PREVIEW_ROWS) : [];
  const rowsText = rows.length > 0 ? JSON.stringify(rows) : '(no rows)';
  const truncatedNote = result.truncated ? ' (truncated)' : '';
  return `Query: ${sql}\nRows (${result.count}${truncatedNote}): ${rowsText}`;
};

type SqlConsoleAiPanelProps = {
  dataSourceId: string;
  dataSourceType?: string | null;
  sql: string;
  onRunSuggestedSql: (sql: string, allowWrite: boolean) => Promise<ExecuteDataSourceQueryResult | null>;
};

export const SqlConsoleAiPanel: React.FC<SqlConsoleAiPanelProps> = ({
  dataSourceId,
  dataSourceType,
  sql,
  onRunSuggestedSql,
}) => {
  const t = useCultureT();
  const modelsQuery = useAvailableAiModelsQuery();
  const saveVerified = useSaveVerifiedQueryMutation();
  const [agencyMode, setAgencyMode] = useState<UiContextChatAgencyMode>(
    () => readChatAgencyMode(AGENCY_SURFACE, UI_CONTEXT_CHAT_AGENCY_MODES, 'read-only'),
  );

  const chatModels = useMemo(
    () => (modelsQuery.data?.models ?? []).filter((model) => isAiModelChatCapable(model)),
    [modelsQuery.data?.models],
  );

  const lastResultPreviewRef = useRef('');
  const agencyModeRef = useRef(agencyMode);
  agencyModeRef.current = agencyMode;

  const handleSend = async ({ prompt, modelId, history, agencyMode: sendAgency }: UiContextChatSendRequest) => {
    const allowWrite = sendAgency === 'agentic';
    const data = await postUiContextAssist(
      '/api/ai/sql-console/assist',
      {
        prompt,
        dataSourceId,
        sqlSnapshot: sql,
        previousResultPreview: lastResultPreviewRef.current,
        allowWrite,
        modelId,
        history,
      },
      t('sqlConsole.ai.requestFailed'),
    );

    const commands = mapUiContextAssistCommandStrings(data.commands, (command, index) => ({
      id: `sql-console-cmd-${Date.now()}-${index}`,
      command,
      language: 'sql',
      effect: validateExecuteDataSourceSql(command, dataSourceType ?? '').ok ? 'read' : 'write',
      status: 'pending',
    }));

    return {
      text: data.text?.trim() || '',
      commands,
    };
  };

  return (
    <UiContextChatPanel
      welcomeText={t('sqlConsole.ai.welcome')}
      placeholder={t('sqlConsole.ai.placeholder')}
      sendingLabel={t('sqlConsole.ai.sending')}
      promptAriaLabel={t('sqlConsole.ai.promptAriaLabel')}
      sendTitle={t('sqlConsole.ai.sendTitle')}
      models={chatModels.map((model) => ({ id: model.id, name: model.name }))}
      defaultModelId={modelsQuery.data?.defaultModelId}
      modelsLoading={modelsQuery.isLoading}
      aiEnabled={modelsQuery.data?.enabled ?? false}
      disabledBanner={t('sqlConsole.ai.disabled')}
      emptyModelsBanner={t('sqlConsole.ai.noModels')}
      panelKey={WORKSPACE_SPLIT_PANEL_KEYS.sqlConsoleAiPanel}
      sessionHistoryKey={`sql-console:${dataSourceId}`}
      commandRunLabel={t('sqlConsole.ai.commandRun')}
      commandRunningLabel={t('sqlConsole.ai.commandRunning')}
      commandRanLabel={t('sqlConsole.ai.commandRan')}
      commandFailedLabel={t('sqlConsole.ai.commandFailed')}
      commandPendingHint={t('sqlConsole.ai.commandPendingHint')}
      agencyModes={UI_CONTEXT_CHAT_AGENCY_MODES}
      agencyMode={agencyMode}
      agencyPickerVariant="dropdown"
      agencyAriaLabel={t('sqlConsole.ai.agencyAriaLabel')}
      onAgencyModeChange={(next) => {
        setAgencyMode(next);
        persistChatAgencyMode(AGENCY_SURFACE, next);
      }}
      onSend={handleSend}
      commandExtraAction={{
        label: t('dbEnrichment.sqlConsole.approve'),
        title: t('dbEnrichment.sqlConsole.approveHint'),
        onAction: ({ command, prompt }) => {
          const questionText = prompt.trim();
          if (!questionText || command.effect !== 'read' || saveVerified.isPending) {
            showAppFeedbackToast(t('dbEnrichment.sqlConsole.approveReadOnly'), { type: 'warning' });
            return;
          }
          saveVerified.mutate(
            { questionText: questionText.slice(0, 2000), answerKind: 'sql', dataSourceId, sql: command.command },
            {
              onSuccess: () => showAppFeedbackToast(t('dbEnrichment.sqlConsole.approved'), { type: 'success' }),
              onError: (error) => showAppFeedbackToast(
                `${t('endo.verifiedQuery.failed')} ${error instanceof Error ? error.message : String(error)}`,
                { type: 'error' },
              ),
            },
          );
        },
      }}
      onRunCommand={async ({ command }) => {
        const result = await onRunSuggestedSql(command.command, agencyModeRef.current === 'agentic');
        if (result === null) {
          throw new Error(t('sqlConsole.ai.queryDidNotRun'));
        }
        lastResultPreviewRef.current = formatResultPreview(command.command, result);
      }}
    />
  );
};
