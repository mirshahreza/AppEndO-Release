/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG } from '../../../../shared/api/contracts/studioTools/config';

const state = vi.hoisted(() => ({ roles: ['ADMIN'] as string[], studioTools: undefined as unknown }));

vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 1, username: 'u', roles: state.roles } }),
}));
vi.mock('../../../../shared/api/queries/boot', () => ({
  useAppBootQuery: () => ({ data: { studioTools: state.studioTools } }),
}));
vi.mock('../../../../shared/api/queries/access-assistant', () => ({
  useAccessAssistantEligibilityQuery: () => ({ data: undefined, isSuccess: false, isError: false }),
}));

import { StudioToolsMenu } from '../StudioToolsMenu';

const items = DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.items;

function openMenu(): string[] {
  render(<MemoryRouter><StudioToolsMenu pageKey="users" pageTitle="Users" /></MemoryRouter>);
  const trigger = screen.queryByRole('button', { name: 'Studio tools' });
  if (!trigger) return [];
  fireEvent.click(trigger);
  return screen.getAllByRole('menuitem').map((item) => item.textContent ?? '');
}

describe('StudioToolsMenu switches', () => {
  afterEach(() => {
    cleanup();
    state.roles = ['ADMIN'];
    state.studioTools = undefined;
  });

  it('shows every tool by default', () => {
    expect(openMenu()).toEqual(['Access Assistant', 'Inline translations', 'Edit component', 'Page load profile']);
    expect(screen.getAllByRole('separator', { hidden: true })).toHaveLength(3);
  });

  it('leaves out the tools that are off, with no stray separators', () => {
    state.studioTools = { enabled: true, items: { ...items, accessAssistant: false, pageLoadProfile: false } };
    expect(openMenu()).toEqual(['Inline translations', 'Edit component']);
    expect(screen.getAllByRole('separator', { hidden: true })).toHaveLength(1);
  });

  it('is gone when the master switch or every tool is off', () => {
    state.studioTools = { enabled: false, items };
    expect(openMenu()).toEqual([]);
    cleanup();
    state.studioTools = {
      enabled: true,
      items: { accessAssistant: false, inlineTranslations: false, editComponent: false, pageLoadProfile: false },
    };
    expect(openMenu()).toEqual([]);
  });

  it('leaves out Edit component when Client Components is off', () => {
    state.studioTools = { enabled: true, items, builders: { clientComponents: false, serverFunctions: true } };
    expect(openMenu()).toEqual(['Access Assistant', 'Inline translations', 'Page load profile']);
  });

  it('never shows to other roles', () => {
    state.roles = ['USER'];
    expect(openMenu()).toEqual([]);
  });
});
