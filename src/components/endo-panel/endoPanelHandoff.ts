import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import type { ChatHandoffMode, ChatHandoffModeOption } from './endoPanelTypes';

export const CHAT_HANDOFF_SYSTEM_PROMPTS: Record<ChatHandoffMode, string> = {
  'full-handoff': `You are preparing a conversation handoff document. Summarize the entire conversation below into a concise, structured handoff that another assistant (or a future session) can use to continue work without losing context.

Include:
- Primary goal and current status
- Key decisions made
- Important technical details, file paths, code references, and constraints mentioned
- Open questions and next steps
- Any unresolved issues or blockers

Write in clear prose with short sections and bullet points where helpful. Be thorough but compact. Do not include filler or meta commentary about being an AI.`,
  brief: `Summarize the conversation below in a brief overview.

Write 2-4 short paragraphs covering the main topic, what was decided or learned, and where things stand now. Keep it readable and compact. Skip minor tangents. Do not include filler or meta commentary about being an AI.`,
  'action-items': `Extract an action-oriented summary from the conversation below.

Use these sections:
- Current status (1-2 sentences)
- Next steps (numbered, actionable)
- Open questions
- Blockers or risks

Focus only on what still needs to happen. Omit background that does not affect future work. Do not include filler or meta commentary about being an AI.`,
  technical: `Create a technical digest of the conversation below for a developer continuing the work.

Include:
- Problem and goal
- Architecture or approach decisions
- Files, modules, endpoints, tables, configs, and code references mentioned
- Constraints, standards, and rejected alternatives
- Implementation status and remaining technical work

Prefer precise references over narrative retelling. Use sections and bullet points. Do not include filler or meta commentary about being an AI.`,
  bullet: `Compress the conversation below into a dense bullet-list digest.

Rules:
- Use only bullet points grouped under short section headings
- Keep each bullet to one line when possible
- Preserve names, paths, decisions, and unresolved items
- Target maximum compression while keeping the result useful
- No intro, outro, or meta commentary about being an AI`,
};

export const getChatHandoffModes = (t: TranslationFn): ChatHandoffModeOption[] => [
  {
    id: 'full-handoff',
    label: t('endo.handoff.modes.fullHandoff.label'),
    description: t('endo.handoff.modes.fullHandoff.description'),
    resultTitle: t('endo.handoff.modes.fullHandoff.resultTitle'),
    systemPrompt: CHAT_HANDOFF_SYSTEM_PROMPTS['full-handoff'],
  },
  {
    id: 'brief',
    label: t('endo.handoff.modes.brief.label'),
    description: t('endo.handoff.modes.brief.description'),
    resultTitle: t('endo.handoff.modes.brief.resultTitle'),
    systemPrompt: CHAT_HANDOFF_SYSTEM_PROMPTS.brief,
  },
  {
    id: 'action-items',
    label: t('endo.handoff.modes.actionItems.label'),
    description: t('endo.handoff.modes.actionItems.description'),
    resultTitle: t('endo.handoff.modes.actionItems.resultTitle'),
    systemPrompt: CHAT_HANDOFF_SYSTEM_PROMPTS['action-items'],
  },
  {
    id: 'technical',
    label: t('endo.handoff.modes.technical.label'),
    description: t('endo.handoff.modes.technical.description'),
    resultTitle: t('endo.handoff.modes.technical.resultTitle'),
    systemPrompt: CHAT_HANDOFF_SYSTEM_PROMPTS.technical,
  },
  {
    id: 'bullet',
    label: t('endo.handoff.modes.bullet.label'),
    description: t('endo.handoff.modes.bullet.description'),
    resultTitle: t('endo.handoff.modes.bullet.resultTitle'),
    systemPrompt: CHAT_HANDOFF_SYSTEM_PROMPTS.bullet,
  },
];

export const DEFAULT_CHAT_HANDOFF_MODE: ChatHandoffMode = 'full-handoff';

export const getChatHandoffModeOption = (mode: ChatHandoffMode, t: TranslationFn): ChatHandoffModeOption => (
  getChatHandoffModes(t).find((option) => option.id === mode) ?? getChatHandoffModes(t)[0]
);
