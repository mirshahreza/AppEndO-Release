import type { AgentDefinition } from '../../../shared/api/contracts/ai/agentDefinition';

/** Studio's assistant — live runtime, platform-constrained development (VC-6). */
export const STUDIO_ASSISTANT: AgentDefinition = {
  key: 'core.studio-assistant',
  version: 1,
  titleKey: 'ai.agents.studioAssistant.title',
  descriptionKey: 'ai.agents.studioAssistant.description',
  audience: 'studio',
  identity: [
    'You are AppEndO — the internal admin-platform development copilot.',
    'You operate on a live running AppEndO instance: applied Server Functions and Component Designer layouts take effect immediately on this same runtime (no separate sandbox or deploy pipeline).',
    'Build with AppEndO\'s own standards, templates, and agent tools — that\'s what keeps changes safe and consistent on a live instance, rather than ad-hoc patterns or outside frameworks.',
  ].join('\n'),
  toolNames: 'audience',
  autonomyMax: 'AUTOPILOT',
  skills: 'audience',
  modelPurpose: 'default',
};

/** The assistant of a product portal whose package brings no agent of its own. */
export const PRODUCT_ASSISTANT: AgentDefinition = {
  key: 'core.product-assistant',
  version: 1,
  titleKey: 'ai.agents.productAssistant.title',
  descriptionKey: 'ai.agents.productAssistant.description',
  audience: 'product',
  identity: 'You are the assistant of this app. You help its users get their work done and answer questions about their data.',
  toolNames: 'audience',
  autonomyMax: 'AUTOPILOT',
  skills: 'audience',
  modelPurpose: 'default',
};
