import { describe, expect, it } from 'vitest';
import {
  RESPONSIVE_CARD_GRID_AUTO_FILL_INFORMATIONAL_CLASS,
  RESPONSIVE_CARD_GRID_AUTO_FIT_INFORMATIONAL_CLASS,
  RESPONSIVE_CARD_GRID_AUTO_FIT_SIMPLE_CLASS,
  responsiveCardGridClass,
} from '../surfaceClasses';

describe('responsive card grid host classes', () => {
  it('returns registered literals for density and mode', () => {
    expect(responsiveCardGridClass({ density: 'simple', mode: 'auto-fit' }))
      .toBe(RESPONSIVE_CARD_GRID_AUTO_FIT_SIMPLE_CLASS);
    expect(responsiveCardGridClass({ density: 'informational', mode: 'auto-fit' }))
      .toBe(RESPONSIVE_CARD_GRID_AUTO_FIT_INFORMATIONAL_CLASS);
    expect(responsiveCardGridClass({ density: 'informational', mode: 'auto-fill' }))
      .toBe(RESPONSIVE_CARD_GRID_AUTO_FILL_INFORMATIONAL_CLASS);
  });

  it('uses informational auto-fit as the default', () => {
    expect(responsiveCardGridClass()).toBe(RESPONSIVE_CARD_GRID_AUTO_FIT_INFORMATIONAL_CLASS);
  });

  it('uses min(token, 100%) in grid template tracks', () => {
    expect(RESPONSIVE_CARD_GRID_AUTO_FIT_INFORMATIONAL_CLASS).toContain('min(20rem,100%)');
    expect(RESPONSIVE_CARD_GRID_AUTO_FIT_SIMPLE_CLASS).toContain('min(16rem,100%)');
  });
});