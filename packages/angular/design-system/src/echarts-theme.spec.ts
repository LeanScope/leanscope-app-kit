import { buildEchartsTheme } from './echarts-theme';

describe('buildEchartsTheme', () => {
  it('takes every colour from the tokens', () => {
    const tokens: Record<string, string> = { '--font-sans': ' Brand Sans ' };
    const read = (t: string) => tokens[t] ?? `var(${t})`;
    const theme = buildEchartsTheme(read, (css) => `resolved:${css}`);
    expect(theme.color).toHaveLength(8);
    expect(theme.color[0]).toBe('resolved:var(--chart-1)');
    expect(theme.textStyle.fontFamily).toBe('Brand Sans');
    expect(theme.valueAxis.splitLine.lineStyle.color).toBe('resolved:var(--chart-grid)');
  });
});
