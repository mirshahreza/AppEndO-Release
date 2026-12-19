import { describe, expect, it } from 'vitest';
import { buildAiChatLaunchDescriptorForEntity } from '../caclLaunchCulture';

describe('buildAiChatLaunchDescriptorForEntity (CACL-Q13)', () => {
  const t = (key: string) => {
    const map: Record<string, string> = {
      'feedback.askAppendo.sessionTitle': 'Ticket #{id}',
      'feedback.askAppendo.prompt': 'Summarize',
    };
    return map[key] ?? key;
  };

  it('builds descriptors from culture keys', () => {
    expect(buildAiChatLaunchDescriptorForEntity('feedback', 4, 'test', t)).toEqual({
      source: 'test',
      entityType: 'feedback',
      entityId: 4,
      title: 'Ticket #4',
      suggestedPrompt: 'Summarize',
    });
    expect(buildAiChatLaunchDescriptorForEntity('feedback', 0, 'x', t)).toBeNull();
  });
});