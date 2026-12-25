import React, { useEffect, useState } from 'react';
import { ListChecks, ShieldCheck } from 'lucide-react';
import type { AiMcpServerPublicConfig, AiMcpToolReviewItem } from '../../../../shared/api/contracts/ai/types';
import { formatDeleteErrorMessage } from '../../../../shared/api/mutationErrorMessage';
import { useReviewMcpServerMutation } from '../../../../shared/api/queries/mcpServers';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { UiCheckboxChoice } from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS } from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  isolateText,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

type McpServerReviewModalProps = {
  server: AiMcpServerPublicConfig | null;
  onClose: () => void;
  onApproved: (server: AiMcpServerPublicConfig) => void;
};

const STATE_TONE: Record<AiMcpToolReviewItem['state'], string> = {
  new: 'text-indigo-600',
  changed: 'text-rose-600',
  approved: 'text-emerald-700',
};

/**
 * #327 P4 — an administrator approves an external MCP server: first how it starts, then its tools as
 * the server describes them. The assistant gets only tools approved here, unchanged.
 */
export const McpServerReviewModal: React.FC<McpServerReviewModalProps> = ({ server, onClose, onApproved }) => {
  const t = useSettingsFormT();
  const review = useReviewMcpServerMutation();
  const [tools, setTools] = useState<AiMcpToolReviewItem[] | null>(null);
  const [toolsHash, setToolsHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const serverId = server?.id;

  useEffect(() => {
    setTools(null);
    setToolsHash(null);
    setError(null);
  }, [serverId]);

  if (!server?.review) return null;
  const { fingerprint, launch } = server.review;
  const isLocal = server.transport === 'stdio';

  const submit = async () => {
    setError(null);
    try {
      const result = await review.mutateAsync({
        id: server.id,
        fingerprint,
        ...(toolsHash && tools ? {
          toolsHash,
          readOnlyTools: tools.filter((tool) => tool.readOnly).map((tool) => tool.name),
        } : {}),
      });
      if (result.approved) {
        onApproved(server);
        return;
      }
      setTools(result.tools);
      setToolsHash(result.toolsHash);
    } catch (submitError) {
      setTools(null);
      setToolsHash(null);
      setError(formatDeleteErrorMessage(submitError, t, 'settings.mcp.review.failed'));
    }
  };

  const setReadOnly = (name: string, readOnly: boolean) => {
    setTools((current) => current?.map((tool) => (tool.name === name ? { ...tool, readOnly } : tool)) ?? null);
  };

  const title = t('settings.mcp.review.title', { name: isolateText(server.label) });
  return (
    <CreateEditModalShell
      size="3xl"
      title={<SettingsDialogTitle icon={<ShieldCheck className="h-4 w-4 text-emerald-700" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(review.isPending, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={review.isPending} />
          <SettingsDialogSubmitButton
            onClick={() => { void submit(); }}
            isBusy={review.isPending}
            icon={tools
              ? <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              : <ListChecks className="h-3.5 w-3.5" aria-hidden />}
            label={t(tools ? 'settings.mcp.review.approve' : isLocal ? 'settings.mcp.review.startAndRead' : 'settings.mcp.review.read')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <SettingsDialogError message={error} />
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>
          {t(isLocal ? 'settings.mcp.review.localHint' : 'settings.mcp.review.remoteHint')}
        </p>
        <p dir="ltr" className={cn('break-all font-mono text-xs', TEXT_STRONG_CLASS)}>{launch}</p>
        {tools ? (
          <>
            <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>
              {t(tools.length > 0 ? 'settings.mcp.review.toolsHint' : 'settings.mcp.review.noTools')}
            </p>
            <ul className="flex flex-col gap-3">
              {tools.map((tool) => (
                <li key={tool.name} className="flex flex-col gap-1">
                  <span className="flex items-center gap-2 text-xs">
                    <span dir="ltr" className={cn('font-mono', TEXT_STRONG_CLASS)}>{tool.name}</span>
                    <span className={STATE_TONE[tool.state]}>{t(`settings.mcp.review.state.${tool.state}`)}</span>
                  </span>
                  <span dir="auto" className={cn('whitespace-pre-wrap text-xs', TEXT_MUTED_CLASS)}>{tool.description}</span>
                  <UiCheckboxChoice
                    id={`mcp-review-read-only-${tool.name}`}
                    checked={tool.readOnly}
                    disabled={review.isPending}
                    onChange={(checked) => setReadOnly(tool.name, checked)}
                  >
                    {t('settings.mcp.review.readOnly')}
                  </UiCheckboxChoice>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
