import { describe, expect, it } from 'vitest';
import {
  isStepWizardTabColorCustom,
  resolveStepWizardTabAppearance,
  resolveStepWizardTabColorMode,
} from '../stepWizardTabColor';

import { TEXT_SECONDARY_CLASS } from '../neutralTones';

describe('stepWizardTabColor', () => {
  it('defaults omitted and theme to the accent wash recipe', () => {
    expect(resolveStepWizardTabColorMode(undefined)).toBe('theme');
    expect(resolveStepWizardTabColorMode('theme')).toBe('theme');

    const selected = resolveStepWizardTabAppearance(undefined, 'selected', false);
    expect(selected.className).toContain('--app-accent-500)_18%');
    expect(selected.className).toContain('--app-nav-group-header-text');
    expect(selected.iconClassName).toContain('--app-nav-group-header-text');

    const unselected = resolveStepWizardTabAppearance('theme', 'unselected', true);
    expect(unselected.className).toContain('--app-nav-group-header-text');
    expect(unselected.iconClassName).toContain('--app-nav-group-header-text');
  });

  it.each([
    ['theme', 'theme' as const],
    ['gray', 'gray' as const],
    ['custom', { selected: '#0EA5E9', unselected: '#64748B' }],
  ])('%s fills and underlines only the current step', (_name, tabColor) => {
    const restingFill = (state: 'selected' | 'unselected' | 'upcoming') => {
      const look = resolveStepWizardTabAppearance(tabColor, state, true);
      const resting = look.className.split(' ').filter((name) => !name.startsWith('hover:'));
      return {
        filled: look.style
          ? look.style['--step-tab-fill'] !== 'transparent'
          : resting.some((name) => name.startsWith('bg-')),
        underlined: resting.some((name) => name === 'after:bg-current'),
      };
    };
    expect(restingFill('selected')).toEqual({ filled: true, underlined: true });
    expect(restingFill('unselected')).toEqual({ filled: false, underlined: false });
    expect(restingFill('upcoming')).toEqual({ filled: false, underlined: false });
  });

  it('gray keeps the slate/nav recipe', () => {
    expect(resolveStepWizardTabColorMode('gray')).toBe('gray');

    const selected = resolveStepWizardTabAppearance('gray', 'selected', true);
    expect(selected.className).toContain('bg-slate-200/90');
    expect(selected.iconClassName).toContain('text-slate-800');

    const unselected = resolveStepWizardTabAppearance('gray', 'unselected', true);
    expect(unselected.className).toContain('text-text-nav');
    expect(unselected.className).toContain('hover:bg-slate-50/80');
  });

  it('keeps steps ahead neutral, unlike the steps already passed', () => {
    const passed = resolveStepWizardTabAppearance('theme', 'unselected', true);
    const upcoming = resolveStepWizardTabAppearance('theme', 'upcoming', true);
    expect(upcoming.className).toContain(TEXT_SECONDARY_CLASS);
    expect(upcoming.className).not.toContain('--app-nav-group-header-text');
    expect(passed.className).not.toContain(TEXT_SECONDARY_CLASS);
  });

  it('accepts any CSS color, not only hex', () => {
    const look = resolveStepWizardTabAppearance({ selected: 'var(--brand)', unselected: 'rgb(1 2 3)' }, 'selected', false);
    expect(look.style?.['--step-tab-fill']).toBe('color-mix(in srgb, var(--brand) 22%, var(--color-white))');
    expect(look.style?.['--step-tab-ink']).toBe('color-mix(in srgb, var(--brand) 45%, var(--ink-mix))');
  });

  it('custom pair paints mild washes from the two hexes', () => {
    const custom = { selected: '#0EA5E9', unselected: '#64748B' };
    expect(isStepWizardTabColorCustom(custom)).toBe(true);
    expect(resolveStepWizardTabColorMode(custom)).toBe('custom');

    const selected = resolveStepWizardTabAppearance(custom, 'selected', false);
    expect(selected.style?.['--step-tab-fill']).toContain('#0EA5E9');
    expect(selected.style?.['--step-tab-fill']).toContain('22%');
    expect(selected.style?.['--step-tab-ink']).toContain('64%');
    expect(selected.style?.['--step-tab-ink']).toContain('var(--ink-mix)');

    const unselected = resolveStepWizardTabAppearance(custom, 'unselected', true);
    expect(unselected.style?.['--step-tab-fill']).toBe('transparent');
    expect(unselected.style?.['--step-tab-fill-hover']).toContain('#64748B');
    expect(unselected.className).toContain('--step-tab-fill-hover');
  });
});
