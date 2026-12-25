import type { CSSProperties } from 'react';
import { cn } from '../../lib/utils';
import { harmonizeAccentHex, normalizeHex } from '../theme/accentColorUtils';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from './neutralTones';
import { STEP_WIZARD_HEADER_TITLE_INK_CLASS } from './surfaceClasses';

export type StepWizardTabColorPreset = 'gray' | 'theme';

export type StepWizardTabColorCustom = {
  selected: string;
  unselected: string;
};

/** Step-tab tint. A custom color is any CSS color: hex, `var(--…)`, `rgb(…)`. Default `theme` follows the active accent. */
export type StepWizardTabColor = StepWizardTabColorPreset | StepWizardTabColorCustom;

/**
 * Only `selected` is filled, so it always reads as the current step. `unselected` is a step already
 * passed (tinted ink, no fill); `upcoming` is one still ahead, in neutral ink.
 */
export type StepWizardTabState = 'selected' | 'unselected' | 'upcoming' | 'disabled';

type TabCssVars = CSSProperties & {
  '--step-tab-fill'?: string;
  '--step-tab-ink'?: string;
  '--step-tab-fill-hover'?: string;
  '--step-tab-icon'?: string;
};

export type StepWizardTabAppearance = {
  className: string;
  iconClassName: string;
  style?: TabCssVars;
};

export const isStepWizardTabColorCustom = (
  value: StepWizardTabColor | undefined,
): value is StepWizardTabColorCustom => (
  typeof value === 'object' && value != null && typeof value.selected === 'string'
);

export const resolveStepWizardTabColorMode = (
  tabColor: StepWizardTabColor | undefined,
): StepWizardTabColorPreset | 'custom' => {
  if (!tabColor || tabColor === 'theme') return 'theme';
  if (tabColor === 'gray') return 'gray';
  return 'custom';
};

/** Bar under the current step, in the cell's own ink, so the state does not rest on the fill alone. */
const SELECTED_BAR_CLASS = 'relative after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-current after:content-[""]';

const GRAY_DISABLED = { cell: 'bg-slate-50/90 text-slate-400', icon: 'text-slate-300' };
const GRAY_SELECTED = { cell: 'bg-slate-200/90 text-slate-900', icon: 'text-slate-800' };
const GRAY_UNSELECTED = { cell: 'text-text-nav', icon: 'text-text-nav-icon' };

const THEME_SELECTED = {
  cell: `bg-[color:color-mix(in_srgb,var(--app-accent-500)_18%,var(--color-white))] ${STEP_WIZARD_HEADER_TITLE_INK_CLASS}`,
  icon: STEP_WIZARD_HEADER_TITLE_INK_CLASS,
};
const THEME_UNSELECTED = {
  cell: STEP_WIZARD_HEADER_TITLE_INK_CLASS,
  icon: STEP_WIZARD_HEADER_TITLE_INK_CLASS,
};

const customWash = (color: string, percent: number): string => {
  const base = normalizeHex(color) ?? (color.trim() || '#94A3B8');
  return `color-mix(in srgb, ${base} ${percent}%, var(--color-white))`;
};

const customInk = (color: string): string => {
  if (!normalizeHex(color) && color.trim()) {
    // The hue is unknown until the browser resolves it, so mix enough of the mode's ink end to stay readable.
    return `color-mix(in srgb, ${color.trim()} 45%, var(--ink-mix))`;
  }
  const active = harmonizeAccentHex(color, true).active;
  return `color-mix(in srgb, ${active} 64%, var(--ink-mix))`;
};

export const resolveStepWizardTabAppearance = (
  tabColor: StepWizardTabColor | undefined,
  state: StepWizardTabState,
  clickable: boolean,
): StepWizardTabAppearance => {
  const hoverable = clickable && (state === 'unselected' || state === 'upcoming');
  const pointer = clickable && state !== 'disabled' ? 'cursor-pointer' : undefined;
  const mode = resolveStepWizardTabColorMode(tabColor);

  if (state === 'upcoming') {
    return {
      className: cn(TEXT_SECONDARY_CLASS, pointer, hoverable && 'hover:bg-[color:color-mix(in_srgb,var(--app-accent-500)_8%,var(--color-white))]'),
      iconClassName: TEXT_MUTED_CLASS,
    };
  }

  if (mode === 'gray') {
    const pair = state === 'disabled'
      ? GRAY_DISABLED
      : state === 'selected'
        ? GRAY_SELECTED
        : GRAY_UNSELECTED;
    return {
      className: cn(
        pair.cell,
        state === 'selected' && SELECTED_BAR_CLASS,
        pointer,
        hoverable && 'hover:bg-slate-50/80',
      ),
      iconClassName: pair.icon,
    };
  }

  if (mode === 'theme') {
    if (state === 'disabled') {
      return { className: cn(GRAY_DISABLED.cell, pointer), iconClassName: GRAY_DISABLED.icon };
    }
    const pair = state === 'selected' ? THEME_SELECTED : THEME_UNSELECTED;
    return {
      className: cn(
        pair.cell,
        state === 'selected' && SELECTED_BAR_CLASS,
        pointer,
        hoverable && 'hover:bg-[color:color-mix(in_srgb,var(--app-accent-500)_8%,var(--color-white))]',
      ),
      iconClassName: pair.icon,
    };
  }

  if (state === 'disabled') {
    return { className: cn(GRAY_DISABLED.cell, pointer), iconClassName: GRAY_DISABLED.icon };
  }

  const custom = tabColor as StepWizardTabColorCustom;
  const hex = state === 'selected' ? custom.selected : custom.unselected;
  const fill = state === 'selected' ? customWash(hex, 22) : 'transparent';
  const fillHover = customWash(hex, 8);
  const ink = customInk(hex);

  return {
    className: cn(
      'bg-[var(--step-tab-fill)] text-[var(--step-tab-ink)]',
      state === 'selected' && SELECTED_BAR_CLASS,
      pointer,
      hoverable && 'hover:bg-[var(--step-tab-fill-hover)]',
    ),
    iconClassName: 'text-[var(--step-tab-icon)]',
    style: {
      '--step-tab-fill': fill,
      '--step-tab-ink': ink,
      '--step-tab-fill-hover': fillHover,
      '--step-tab-icon': ink,
    },
  };
};
