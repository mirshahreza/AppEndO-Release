// @vitest-environment jsdom
/** #242 — the admin sees the agents and skills and saves the settings of one. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithQueryClient } from '../../../../../test-support/renderWithProviders';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { defaultAgentOverride, type AgentCatalogItem } from '../../../../../shared/api/contracts/ai/agentOverride';
import { AiAgentsModal } from '../AiAgentsModal';

const save = vi.fn(async (_settings: unknown) => ({}));
const items: AgentCatalogItem[] = [
  {
    targetKind: 'agent', key: 'core.product-assistant', version: 1, titleKey: 'ai.agents.productAssistant.title', packageId: null,
    canDisable: false, audience: 'product', portal: null, autonomyMax: 'CO_PILOT', limits: {},
    override: defaultAgentOverride('agent', 'core.product-assistant'),
  },
  {
    targetKind: 'skill', key: 'shop-demo.reports.weekly', version: 1, titleKey: 'shop-demo.weekly', packageId: 'shop-demo',
    canDisable: true, audience: null, portal: null, autonomyMax: null, limits: {},
    override: { ...defaultAgentOverride('skill', 'shop-demo.reports.weekly'), enabled: false },
  },
];

vi.mock('../../../../../shared/api/queries/aiAgents', () => ({
  useAiAgentsQuery: () => ({ data: items, isLoading: false, isError: false }),
  useSaveAgentSettingsMutation: () => ({ mutateAsync: save, isPending: false }),
}));

beforeEach(() => {
  save.mockClear();
  renderWithQueryClient(
    <CultureProvider cultureId="us" translationBundleSource="embedded">
      <AiAgentsModal open models={[]} onClose={() => undefined} />
    </CultureProvider>,
  );
});
afterEach(cleanup);

const edit = (index: number) => {
  fireEvent.click(screen.getAllByRole('button', { name: /^Settings/ })[index]!);
};

describe('AiAgentsModal', () => {
  it('lists agents and skills with where they come from and their state', () => {
    expect(screen.getByText('core.product-assistant')).toBeTruthy();
    expect(screen.getByText('shop-demo')).toBeTruthy();
    expect(screen.getByText('Off')).toBeTruthy();
  });

  it('saves the settings of an agent, and refuses a wrong limit', async () => {
    edit(0);
    const field = (name: string) => screen.getByRole('spinbutton', { name });
    fireEvent.change(field('Most steps per answer'), { target: { value: '-1' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Extra instructions' }), { target: { value: ' Be formal. ' } });
    const dialog = screen.getAllByRole('dialog').at(-1)!;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(field('Most steps per answer'), { target: { value: '8' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({
      ...defaultAgentOverride('agent', 'core.product-assistant'), extraInstructions: 'Be formal.', limits: { maxIterations: 8 },
    }));
  });

  it('offers a skill only what a skill has', () => {
    edit(1);
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Extra instructions' })).toBeTruthy();
  });
});
