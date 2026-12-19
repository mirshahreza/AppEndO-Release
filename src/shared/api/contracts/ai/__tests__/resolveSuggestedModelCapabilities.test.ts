import { describe, expect, it } from 'vitest';

import { resolveSuggestedModelCapabilities } from '../constants';

describe('resolveSuggestedModelCapabilities', () => {
  it('uses catalog preset capabilities for known model ids', () => {
    const caps = resolveSuggestedModelCapabilities('gpt-4o');
    expect(caps.chat).toBe(true);
    expect(caps.vision).toBe(true);
    expect(caps.tools).toBe(true);
  });

  it('applies pattern overrides for specialized models', () => {
    const whisper = resolveSuggestedModelCapabilities('whisper-1');
    expect(whisper.chat).toBe(false);
    expect(whisper.speechToText).toBe(true);

    const realtime = resolveSuggestedModelCapabilities('gpt-realtime-1.5');
    expect(realtime.chat).toBe(true);
    expect(realtime.speechToText).toBe(true);
    expect(realtime.textToSpeech).toBe(true);
    expect(realtime.tools).toBe(true);
  });

  it('falls back to default chat capabilities for unknown ids', () => {
    const caps = resolveSuggestedModelCapabilities('some-custom-model');
    expect(caps.chat).toBe(true);
    expect(caps.vision).toBe(false);
  });
});