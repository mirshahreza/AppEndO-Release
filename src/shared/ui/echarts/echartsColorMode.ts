import type { EChartsOption } from 'echarts';
import type { ResolvedColorMode } from '../../theme/colorMode';
import { ECHARTS_AXIS_LINE, ECHARTS_AXIS_MUTED, ECHARTS_AXIS_STRONG, ECHARTS_GRID_LINE } from './echartsTheme';

/** Canvas cannot use CSS variables, so the mode's values are read from the page (colorModes.css). */
const readVar = (name: string): string => (
  getComputedStyle(document.documentElement).getPropertyValue(name).trim()
);

const COLOR_KEYS = new Set(['color', 'borderColor']);

/** Light neutrals the chart builders write, and the variable that plays the same role in Dim / Dark. */
const NEUTRAL_VARIABLES: Record<string, string> = {
  [ECHARTS_AXIS_MUTED]: '--color-slate-600',
  [ECHARTS_AXIS_STRONG]: '--color-slate-600',
  [ECHARTS_AXIS_LINE]: '--cm-border-strong',
  [ECHARTS_GRID_LINE]: '--cm-border',
};

const swap = (value: unknown, inks: Record<string, string>, key: string): unknown => {
  if (typeof value === 'string') {
    return (COLOR_KEYS.has(key) && inks[value.toLowerCase()]) || value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => swap(entry, inks, key));
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, entry]) => [
      k,
      // `row` is the caller's data record, not styling; radar bands are white / slate-50 stripes.
      k === 'row' ? entry : k === 'splitArea' ? { show: false } : swap(entry, inks, k),
    ]));
  }
  return value;
};

/** Dim / Dark version of a chart option: neutral inks and lines follow the mode, series colors stay. */
export const adaptEchartsOptionToColorMode = (option: EChartsOption, mode: ResolvedColorMode): EChartsOption => {
  if (mode === 'light') {
    return option;
  }
  const inks = Object.fromEntries(Object.entries(NEUTRAL_VARIABLES).map(([hex, name]) => [hex, readVar(name)]));
  // `darkMode` makes ECharts pick light automatic label inks (pie labels) instead of outlined dark ones.
  const next = { ...(swap(option, inks, '') as EChartsOption), darkMode: true };
  if (next.tooltip && !Array.isArray(next.tooltip)) {
    next.tooltip = {
      backgroundColor: readVar('--cm-raised'),
      borderColor: readVar('--cm-border-strong'),
      ...next.tooltip,
      textStyle: { color: readVar('--color-slate-700'), ...next.tooltip.textStyle },
    };
  }
  return next;
};
