import { describe, expect, it } from 'vitest';
import { resolveAccentPanelPosition } from '../AccentColorPicker';

const rect = (left: number, right: number) => ({ left, right, bottom: 100 });

describe('accent palette position (#116 step 5c)', () => {
  it('opens from the trigger start edge when it fits (in-page trigger)', () => {
    expect(resolveAccentPanelPosition(rect(340, 370), 1200, false)).toEqual({ top: 108, left: 340 });
    expect(resolveAccentPanelPosition(rect(830, 860), 1200, true)).toEqual({ top: 108, right: 340 });
  });

  it('grows toward the start at the far end (header trigger)', () => {
    expect(resolveAccentPanelPosition(rect(1100, 1130), 1200, false)).toEqual({ top: 108, left: 750 });
    expect(resolveAccentPanelPosition(rect(70, 100), 1200, true)).toEqual({ top: 108, right: 750 });
  });

  it('never leaves the viewport on a phone', () => {
    // The panel is 94vw wide on a phone, so it starts at the 12px gutter whatever the trigger.
    expect(resolveAccentPanelPosition(rect(20, 50), 390, false).left).toBe(12);
    expect(resolveAccentPanelPosition(rect(300, 330), 390, false).left).toBe(12);
    expect(resolveAccentPanelPosition(rect(300, 330), 390, true).right).toBe(12);
  });
});
