import { describe, expect, it } from 'vitest';
import { buildFunnelChartOption, buildWaterfallChartOption } from '../buildChartOption';

const HOSTILE = '<img src=x onerror=alert(1)>';

const formatterOf = (option: unknown): ((params: unknown) => string) => (
  (option as { tooltip: { formatter: (params: unknown) => string } }).tooltip.formatter
);

describe('chart tooltips', () => {
  it('shows a funnel label from a data row as text', () => {
    const format = formatterOf(buildFunnelChartOption([{ name: HOSTILE, value: 4 }], 'name', 'value', {} as never, {}, true));
    expect(format({ name: HOSTILE, value: 4 })).toBe('&lt;img src=x onerror=alert(1)&gt;: 4');
    expect(format({ name: HOSTILE, value: 4, data: { conversionRate: 50 } })).toBe('&lt;img src=x onerror=alert(1)&gt;: 4 (50%)');
  });

  it('shows a waterfall label from a data row as text', () => {
    const format = formatterOf(buildWaterfallChartOption([{ name: HOSTILE, value: 4 }], 'name', 'value', {} as never));
    expect(format([{ seriesName: 'Change', name: HOSTILE, data: { delta: 4 } }])).toBe('&lt;img src=x onerror=alert(1)&gt;: 4');
  });
});
