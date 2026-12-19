import { describe, expect, it } from 'vitest';
import { ENDO_DEFAULT_DISPLAY_NAME, resolveEndoDisplayName } from '../endoDisplayName';
import { DEFAULT_AI_SETTINGS } from '../../api/contracts/ai/constants';
import {
  AGENT_DISPLAY_NAME_MAX_LENGTH,
  AiValidationError,
  normalizeAiGlobalSettings,
  normalizeAiSettings,
} from '../../api/contracts/ai/validators';

describe('EndO display name (#467)', () => {
  it('falls back to EndO when the setting is empty', () => {
    expect(resolveEndoDisplayName(undefined)).toBe(ENDO_DEFAULT_DISPLAY_NAME);
    expect(resolveEndoDisplayName(null)).toBe('EndO');
    expect(resolveEndoDisplayName('   ')).toBe('EndO');
  });

  it('uses the trimmed setting when present', () => {
    expect(resolveEndoDisplayName('  Helper  ')).toBe('Helper');
  });

  it('prefers the portal assistant name, then the platform setting, then EndO (#32)', () => {
    expect(resolveEndoDisplayName('Helper', '  Sara ')).toBe('Sara');
    expect(resolveEndoDisplayName('Helper', '  ')).toBe('Helper');
    expect(resolveEndoDisplayName('Helper', null)).toBe('Helper');
    expect(resolveEndoDisplayName(undefined, undefined)).toBe('EndO');
  });

  it('normalizes agentDisplayName in AI settings', () => {
    expect(normalizeAiSettings({ ...DEFAULT_AI_SETTINGS, agentDisplayName: '  Helper ' }).agentDisplayName).toBe('Helper');
    expect(normalizeAiSettings({ ...DEFAULT_AI_SETTINGS, agentDisplayName: '  ' }).agentDisplayName).toBeUndefined();
    expect(() => normalizeAiSettings({
      ...DEFAULT_AI_SETTINGS,
      agentDisplayName: 'x'.repeat(AGENT_DISPLAY_NAME_MAX_LENGTH + 1),
    })).toThrow(AiValidationError);
  });

  it('global settings keep the current name when omitted and clear it when sent empty', () => {
    const current = normalizeAiSettings({ ...DEFAULT_AI_SETTINGS, agentDisplayName: 'Helper' });
    expect(normalizeAiGlobalSettings({ enabled: true }, current).agentDisplayName).toBe('Helper');
    expect(normalizeAiGlobalSettings({ agentDisplayName: 'Guide' }, current).agentDisplayName).toBe('Guide');
    expect(normalizeAiGlobalSettings({ agentDisplayName: '' }, current).agentDisplayName).toBeUndefined();
  });
});
