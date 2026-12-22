// @vitest-environment jsdom
import type { EChartsOption } from 'echarts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { adaptEchartsOptionToColorMode } from '../echartsColorMode';
import { ECHARTS_AXIS_STRONG } from '../echartsTheme';

const row = { color: '#64748b' };
const option = {
  darkMode: false,
  textStyle: { color: '#64748b' },
  tooltip: { trigger: 'axis' },
  xAxis: { axisLine: { lineStyle: { color: '#cbd5e1' } }, axisLabel: { color: ECHARTS_AXIS_STRONG } },
  series: [{ type: 'bar', itemStyle: { color: '#0ea5e9' }, label: { color: '#ffffff' }, data: [{ value: 1, row }] }],
} as EChartsOption;

describe('adaptEchartsOptionToColorMode', () => {
  beforeEach(() => {
    const root = document.documentElement.style;
    root.setProperty('--color-slate-600', '#a4afc0');
    root.setProperty('--cm-border-strong', '#3f4d66');
    root.setProperty('--cm-raised', '#1f2a40');
  });
  afterEach(() => document.documentElement.removeAttribute('style'));

  it('leaves the light option untouched', () => {
    expect(adaptEchartsOptionToColorMode(option, 'light')).toBe(option);
  });

  it('swaps neutral inks and lines, keeps series colors and data rows', () => {
    const dark = adaptEchartsOptionToColorMode(option, 'dark') as Record<string, any>;
    expect(dark.darkMode).toBe(true);
    expect(dark.textStyle.color).toBe('#a4afc0');
    expect(dark.xAxis.axisLine.lineStyle.color).toBe('#3f4d66');
    expect(dark.xAxis.axisLabel.color).toBe('#a4afc0');
    expect(dark.tooltip).toMatchObject({ trigger: 'axis', backgroundColor: '#1f2a40' });
    expect(dark.series[0].itemStyle.color).toBe('#0ea5e9');
    expect(dark.series[0].label.color).toBe('#ffffff');
    expect(dark.series[0].data[0].row).toBe(row);
    expect((option as Record<string, any>).textStyle.color).toBe('#64748b');
  });
});
