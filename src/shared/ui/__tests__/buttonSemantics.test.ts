import { describe, expect, it } from 'vitest';
import { BUTTON_INTENT_CLASS } from '../buttonSemantics';
import { SOFT_TONE_CLASS } from '../paletteHues';

describe('BUTTON_INTENT_CLASS', () => {
  it.each(['secondary', 'utility', 'cancel', 'toggle-off'] as const)('%s is neutral slate', (intent) => {
    expect(BUTTON_INTENT_CLASS[intent]).toBe(SOFT_TONE_CLASS.slate);
  });

  it('keeps a pressed tool visibly different from one that is not pressed', () => {
    expect(BUTTON_INTENT_CLASS['toggle-on']).not.toBe(BUTTON_INTENT_CLASS['toggle-off']);
  });
});
