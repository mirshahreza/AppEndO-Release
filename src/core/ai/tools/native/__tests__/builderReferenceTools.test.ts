import { describe, expect, it } from 'vitest';
import { BASE_COMPONENT_USAGE_CARDS } from '../../../../../features/base-components/catalog/usage/baseComponentUsageCards';
import { SERVER_UTILITY_TOPICS } from '../../../../../domain/dev-reference/devReferenceTopics';
import { getBaseComponentGuideTool } from '../getBaseComponentGuide';
import { getSandboxReferenceTool } from '../getSandboxReference';

const run = async (tool: typeof getBaseComponentGuideTool, args: Record<string, unknown>) =>
  await tool.execute(args, {} as never) as { ok: boolean; error?: string; data?: any };

describe('get_base_component_guide', () => {
  it('lists every component of the Base Components page', async () => {
    const result = await run(getBaseComponentGuideTool, {});
    expect(result.data.components).toHaveLength(BASE_COMPONENT_USAGE_CARDS.length);
  });

  it('matches a task to the right control', async () => {
    const result = await run(getBaseComponentGuideTool, { query: 'delete destructive action' });
    expect(result.data.decisions[0]).toMatchObject({ componentId: 'confirm' });
  });

  it('loads one full guide with rules and real props', async () => {
    const result = await run(getBaseComponentGuideTool, { componentId: 'grid' });
    expect(result.data.useWhen.length).toBeGreaterThan(0);
    expect(result.data.avoidWhen.length).toBeGreaterThan(0);
    expect(result.data.props.length).toBeGreaterThan(0);
  });

  it('refuses an unknown component', async () => {
    expect(await run(getBaseComponentGuideTool, { componentId: 'nope' })).toMatchObject({ ok: false, error: 'component_not_found' });
  });
});

describe('get_sandbox_reference', () => {
  it('gives globals, limits and every topic of the Developer Reference page', async () => {
    const result = await run(getSandboxReferenceTool, {});
    expect(result.data.topics).toHaveLength(SERVER_UTILITY_TOPICS.length);
    expect(result.data.globals.map((entry: { name: string }) => entry.name)).toContain('db');
    expect(result.data.blockedGlobals).toContain('process');
  });

  it('has a snippet for every topic', async () => {
    for (const topic of SERVER_UTILITY_TOPICS) {
      const result = await run(getSandboxReferenceTool, { topic: topic.id });
      expect(result.data.snippets.join('').trim(), topic.id).not.toBe('');
    }
  });

  it('finds a topic by words', async () => {
    const result = await run(getSandboxReferenceTool, { query: 'role guard' });
    expect(result.data.topics[0].id).toBe('role-guard');
  });

  it('refuses an unknown topic', async () => {
    expect(await run(getSandboxReferenceTool, { topic: 'nope' })).toMatchObject({ ok: false, error: 'topic_not_found' });
  });
});
