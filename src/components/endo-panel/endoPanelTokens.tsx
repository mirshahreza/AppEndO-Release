import React from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import {
    estimateChatMessagesTokens,
    estimateStoredMessageTokens,
    estimateTextTokens,
    formatApproxTokensK
} from '../../shared/lib/endo/chatTurnTokenUsage';
import { withCultureVars } from './endoPanelChrome';
import type { ChatAttachment, ChatMessage } from './endoPanelTypes';

export const ESTIMATED_IMAGE_TOKENS = 765;

export const MESSAGE_ROLE_OVERHEAD_TOKENS = 4;

export const estimateAttachmentTokens = (attachments: ChatAttachment[] | undefined): number => {
  if (!attachments?.length) return 0;
  return attachments.reduce((sum, attachment) => (
    sum + (attachment.kind === 'image' ? ESTIMATED_IMAGE_TOKENS : estimateTextTokens(attachment.name) + 32)
  ), 0);
};

export const estimateChatTokens = (messages: ChatMessage[]): number => estimateChatMessagesTokens(messages);

export const estimateMessageTokens = (message: ChatMessage): number => estimateStoredMessageTokens(message);

export const formatApproxTurnTokensK = formatApproxTokensK;

export const estimateCurrentTokens = (
  messages: ChatMessage[],
  draftText: string,
  draftAttachments: ChatAttachment[],
): number => {
  const historyTokens = estimateChatTokens(messages);
  const draftTokens = estimateTextTokens(draftText) + estimateAttachmentTokens(draftAttachments);
  const draftOverhead = draftText.trim() || draftAttachments.length ? MESSAGE_ROLE_OVERHEAD_TOKENS : 0;
  return historyTokens + draftTokens + draftOverhead;
};

export const formatTokenCount = (tokens: number): string => {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 100_000) return `${Math.round(tokens / 1000)}k`;
  if (tokens >= 10_000) return `${(tokens / 1000).toFixed(1)}k`;
  return String(tokens);
};

export const getRingFillRatio = (usedTokens: number, limitTokens: number): number => {
  if (usedTokens <= 0 || limitTokens <= 0) return 0;
  const ratio = usedTokens / limitTokens;
  // Boost low ratios so the ring visibly tracks chat growth on large context windows.
  return Math.min(1, Math.sqrt(ratio * 12));
};

export const TokenUsageRing: React.FC<{
  usedTokens: number;
  limitTokens: number;
}> = ({
  usedTokens,
  limitTokens,
}) => {
  const fillRatio = getRingFillRatio(usedTokens, limitTokens);
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - fillRatio);
  const fillPercent = limitTokens > 0 ? Math.min(100, (usedTokens / limitTokens) * 100) : 0;
  const progressColor = fillPercent >= 90
    ? '#f43f5e'
    : fillPercent >= 75
      ? '#f59e0b'
      : '#0891b2';

  return (
    <svg
      className="h-3.5 w-3.5 shrink-0 -rotate-90"
      viewBox="0 0 18 18"
      aria-hidden
    >
      <circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        stroke="#cbd5e1"
        strokeWidth="2"
      />
      <circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        stroke={progressColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
      />
    </svg>
  );
};

export const ChatTokenIndicator: React.FC<{
  usedTokens: number;
  limitTokens: number;
  onHandoffClick?: () => void;
  disabled?: boolean;
}> = ({
  usedTokens,
  limitTokens,
  onHandoffClick,
  disabled = false,
}) => {
  const t = useCultureT();
  const fillPercent = limitTokens > 0 ? Math.min(100, (usedTokens / limitTokens) * 100) : 0;
  const tokenLabel = withCultureVars(t('endo.tokenUsage.label'), {
    tokens: formatTokenCount(usedTokens),
    percent: Math.round(fillPercent),
  });
  const canHandoff = Boolean(onHandoffClick) && !disabled;

  return (
    <button
      type="button"
      data-chat-handoff
      className={cn(
        'flex items-center rounded p-0 transition-colors',
        canHandoff && 'cursor-pointer hover:bg-slate-100',
        !canHandoff && 'cursor-default',
        disabled && 'opacity-50',
      )}
      title={canHandoff ? withCultureVars(t('endo.tokenUsage.summarizeTitle'), { label: tokenLabel }) : tokenLabel}
      aria-label={canHandoff
        ? withCultureVars(t('endo.tokenUsage.summarizeAria'), { tokens: usedTokens })
        : withCultureVars(t('endo.tokenUsage.aria'), { tokens: usedTokens })}
      disabled={!canHandoff}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onHandoffClick}
    >
      <TokenUsageRing usedTokens={usedTokens} limitTokens={limitTokens} />
    </button>
  );
};
