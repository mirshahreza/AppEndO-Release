// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { AiAutonomyEvalCeiling } from '../../../shared/api/contracts/ai/evalAutonomy';
import { AgentAutonomyDropdown, resolveChatAutonomyTier } from '../endoPanelChrome';

vi.mock('../../../core/culture/CultureContext', () => ({
  useCultureT: () => (key: string) => key,
}));

const ceiling = (maxTier: AiAutonomyEvalCeiling['maxTier'], reason: AiAutonomyEvalCeiling['reason']): AiAutonomyEvalCeiling => ({
  barKey: 'package-code',
  maxTier,
  reason,
  passed: 0,
  total: 5,
  passRate: 0,
  bar: { autopilotAt: 0.9, copilotAt: 0.6 },
});

afterEach(cleanup);

describe('#31 decision 20 — autonomy picker and the eval ceiling', () => {
  it('shows a tier above the eval ceiling disabled, with the reason', () => {
    const onChange = vi.fn();
    render(
      <AgentAutonomyDropdown
        tier="CO_PILOT"
        allowedTiers={['ADVISOR_ONLY', 'CO_PILOT', 'AUTOPILOT']}
        evalCeiling={ceiling('CO_PILOT', 'below-autopilot-bar')}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /endo\.autonomy\.ariaLabel/ }));
    const options = screen.getAllByRole('option');
    const autopilot = options.find((option) => option.textContent?.includes('endo.autonomy.autopilot.label'))!;
    expect(autopilot).toBeDisabled();
    expect(autopilot).toHaveTextContent('endo.autonomy.evalCeiling.belowAutopilotBar');
    expect(autopilot).toHaveAttribute('title', 'endo.autonomy.evalCeiling.belowAutopilotBar');
    fireEvent.click(autopilot);
    expect(onChange).not.toHaveBeenCalled();
    const advisor = options.find((option) => option.textContent?.includes('endo.autonomy.advisorOnly.label'))!;
    expect(advisor).not.toBeDisabled();
  });

  it('offers every allowed tier when the kind clears the AUTOPILOT bar', () => {
    render(
      <AgentAutonomyDropdown
        tier="CO_PILOT"
        allowedTiers={['ADVISOR_ONLY', 'CO_PILOT', 'AUTOPILOT']}
        evalCeiling={ceiling('AUTOPILOT', 'meets-autopilot-bar')}
        onChange={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /endo\.autonomy\.ariaLabel/ }));
    screen.getAllByRole('option').forEach((option) => expect(option).not.toBeDisabled());
  });

  it('the chat sends the chosen tier only within the ceiling, else the default lowered to it', () => {
    const access = { defaultTier: 'CO_PILOT' as const, allowedTiers: ['ADVISOR_ONLY', 'CO_PILOT', 'AUTOPILOT'] as const };
    const allowed = { ...access, allowedTiers: [...access.allowedTiers] };
    expect(resolveChatAutonomyTier(allowed, ceiling('AUTOPILOT', 'meets-autopilot-bar'), 'AUTOPILOT')).toBe('AUTOPILOT');
    expect(resolveChatAutonomyTier(allowed, ceiling('CO_PILOT', 'no-live-number'), 'AUTOPILOT')).toBe('CO_PILOT');
    expect(resolveChatAutonomyTier(allowed, ceiling('ADVISOR_ONLY', 'below-co-pilot-bar'), undefined)).toBe('ADVISOR_ONLY');
    expect(resolveChatAutonomyTier(allowed, undefined, undefined)).toBe('CO_PILOT');
    expect(resolveChatAutonomyTier(undefined, undefined, 'AUTOPILOT')).toBeUndefined();
  });
});
