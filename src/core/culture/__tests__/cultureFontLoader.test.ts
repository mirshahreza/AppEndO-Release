import { describe, expect, it } from 'vitest';
import { cultureFontExtraWeights, resolveCultureFontFamily } from '../cultureFontLoader';
import { IR_CULTURE_TYPOGRAPHY } from '../cultureTypography';

describe('cultureFontLoader', () => {
  it('resolves the default culture font stack', () => {
    expect(resolveCultureFontFamily(IR_CULTURE_TYPOGRAPHY)).toBe(
      '"Vazirmatn", ui-sans-serif, system-ui, sans-serif',
    );
    expect(cultureFontExtraWeights('noto-sans-arabic')).toEqual([600, 700]);
    expect(cultureFontExtraWeights('vazirmatn')).toEqual([500, 600, 700]);
  });
});
