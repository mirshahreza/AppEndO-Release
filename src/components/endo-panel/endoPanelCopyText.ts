import {
    cloneAgentMessageAttachments,
    resolveChatMessageDisplayContent,
    sanitizeUserMessageForUi,
} from '../../shared/api/contracts/ai/agentMessageAttachments';
import type { AgentPlanPayload, ChangeSet, DesignerHandoffPayload, PostApplyVerificationResult, ProposalViolation } from '../../shared/api/contracts/ai/agentTypes';
import {
    ensureStoredMessagesHaveTokenUsage
} from '../../shared/lib/endo/chatTurnTokenUsage';
import { formatChangeSetPreview } from '../../shared/lib/changeSetPreview';
import type { AgentToolStep, ChatAttachment, ChatMessage } from './endoPanelTypes';

export const formatAttachmentCopyText = (attachments: ChatAttachment[]): string => (
  `[Attachments: ${attachments.map((attachment) => attachment.name).join(', ')}]`
);

export const formatToolStepsCopyText = (steps: AgentToolStep[], thinking?: string): string => {
  const lines = ['[Agent steps]'];
  if (thinking?.trim()) {
    lines.push(thinking.trim());
  }
  steps.forEach((step) => {
    const label = step.activityTitle || step.name;
    const intention = step.intention ? ` — ${step.intention}` : '';
    const argsLine = step.argsOneLiner ? ` · ${step.argsOneLiner}` : '';
    const summary = step.result?.summary ? `: ${step.result.summary}` : '';
    lines.push(`- ${label} (${step.status})${intention}${argsLine}${summary}`);
  });
  return lines.join('\n');
};

export const formatPlanCopyText = (plan: AgentPlanPayload): string => {
  const lines = ['[Plan]', plan.intent];
  plan.steps.forEach((step, index) => {
    lines.push(`${index + 1}. ${step}`);
  });
  if (plan.targetFiles.length) {
    lines.push(`Surface: ${plan.targetFiles.join(', ')}`);
  }
  return lines.join('\n');
};

export const formatProposalCopyText = (
  proposal: { proposalId: string; changeSets: ChangeSet[] },
  validation?: { ok: boolean; violations: ProposalViolation[] },
): string => {
  const lines = [`[Proposed changes (${proposal.changeSets.length})]`];
  if (validation) {
    lines.push(validation.ok ? 'Validation passed' : 'Validation blocked confirm');
    validation.violations.forEach((violation) => {
      lines.push(`- ${violation.message}${violation.ruleId ? ` (${violation.ruleId})` : ''}`);
    });
  }
  proposal.changeSets.forEach((changeSet) => {
    lines.push('');
    lines.push(changeSet.title);
    if (changeSet.summary?.trim()) {
      lines.push(changeSet.summary.trim());
    }
    lines.push(formatChangeSetPreview(changeSet));
  });
  return lines.join('\n');
};

export const formatVerificationCopyText = (verification: PostApplyVerificationResult): string => {
  const lines = [
    verification.ok ? 'Post-apply verification passed' : 'Post-apply verification failed',
  ];
  verification.checks.forEach((check) => {
    lines.push(`${check.ok ? '✓' : '✗'} ${check.message}`);
  });
  return lines.join('\n');
};

export const formatDesignerHandoffCopyText = (items: DesignerHandoffPayload[]): string => (
  ['[Designer handoff]', ...items.map((item) => `- ${item.name} (${item.layoutId})`)].join('\n')
);

export const buildMessageCopyText = (message: ChatMessage): string => {
  const sections: string[] = [];

  if (message.attachments?.length) {
    sections.push(formatAttachmentCopyText(message.attachments));
  }
  if (message.toolSteps?.length || message.agentThinking?.trim()) {
    sections.push(formatToolStepsCopyText(message.toolSteps ?? [], message.agentThinking));
  }
  if (message.vibePlan) {
    sections.push(formatPlanCopyText(message.vibePlan));
  }
  if (message.vibeProposal) {
    sections.push(formatProposalCopyText(message.vibeProposal, message.vibeValidation));
  }
  if (message.vibeVerification) {
    sections.push(formatVerificationCopyText(message.vibeVerification));
  }

  const content = resolveChatMessageDisplayContent(message.content ?? '', message.attachments);
  if (content) {
    sections.push(content);
  }

  if (message.designerHandoff?.length) {
    sections.push(formatDesignerHandoffCopyText(message.designerHandoff));
  }

  return sections.join('\n\n').trim();
};

export const buildConversationTranscript = (messages: ChatMessage[]): string => (
  messages
    .filter((message) => message.role !== 'system')
    .map((message) => {
      const speaker = message.role === 'user' ? 'User' : 'Assistant';
      return `${speaker}: ${buildMessageCopyText(message)}`;
    })
    .join('\n\n')
);

export const serializeMessagesForStorage = (messages: ChatMessage[]) => (
  ensureStoredMessagesHaveTokenUsage(
    messages.map((message) => (
      message.role === 'user'
        ? sanitizeUserMessageForUi(message)
        : {
          role: message.role,
          content: message.content,
          attachments: cloneAgentMessageAttachments(message.attachments),
          ...(message.tokenUsage ? { tokenUsage: message.tokenUsage } : {}),
          ...(message.vibeProposal ? { vibeProposal: message.vibeProposal } : {}),
          ...(message.vibeProposal && message.vibeValidation ? { vibeValidation: message.vibeValidation } : {}),
          ...(message.vibeProposal && message.vibeApplied ? { vibeApplied: true } : {}),
        }
    )),
  )
);

export const cloneChatMessages = (messages: ChatMessage[]): ChatMessage[] => (
  messages.map((message) => {
    if (message.role === 'user') {
      const sanitized = sanitizeUserMessageForUi(message);
      return {
        ...message,
        content: sanitized.content,
        attachments: sanitized.attachments,
      };
    }

    return {
      ...message,
      attachments: cloneAgentMessageAttachments(message.attachments),
    };
  })
);
