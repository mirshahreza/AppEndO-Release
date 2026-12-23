import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChangeSet } from '../../../../shared/api/contracts/ai/agentTypes';

const builders = vi.hoisted(() => ({ clientComponents: true, serverFunctions: true }));
vi.mock('../../../../server/db/studioToolsSettingsStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformStudioToolsConfig: () => ({ enabled: true, items: {}, builders }),
}));

import { createPhase1ToolRegistry } from '../ToolRegistry';
import {
  BUILTIN_CAPABILITY_PACK_REGISTRARS,
  registerBuiltinCapabilityPacks,
} from '../../../../server/services/ai/mcp/builtin';
import { AGENT_PACK_TOOL_GROUPS } from '../../../../server/services/ai/mcp/builtin/agentPackRuntime';
import type { AiCapabilityPackId } from '../../../../shared/api/contracts/ai/capabilityPacks';
import { resolveEndoWriteTarget } from '../endoWriteScope';
import { changeSetService } from '../../../../server/services/ai/changeSet.service';

const COMPONENT_TOOLS = [
  'draft_component_layout', 'draft_application_scaffold', 'designer_insert_palette_item', 'designer_set_prop', 'get_base_component_guide',
];
const FUNCTION_TOOLS = ['draft_server_function', 'get_sandbox_reference'];

const createRegistry = () => {
  const registry = createPhase1ToolRegistry('agent', AGENT_PACK_TOOL_GROUPS);
  registerBuiltinCapabilityPacks(registry, Object.keys(BUILTIN_CAPABILITY_PACK_REGISTRARS) as AiCapabilityPackId[]);
  return registry;
};
const offered = () => {
  const names = createRegistry().listDefinitions().map((tool) => tool.name);
  return [...COMPONENT_TOOLS, ...FUNCTION_TOOLS].filter((name) => names.includes(name));
};
const applyOne = (changeSet: object) => changeSetService.apply(
  { proposalId: 'prop-area', changeSets: [changeSet as ChangeSet], mode: 'agent' } as never, 1, {} as never,
);

describe('builder areas and the assistant', () => {
  beforeEach(() => Object.assign(builders, { clientComponents: true, serverFunctions: true }));

  it('offers every building tool when both areas are on', () => {
    expect(offered()).toEqual([...COMPONENT_TOOLS, ...FUNCTION_TOOLS]);
    expect(resolveEndoWriteTarget('workspace/designer/a.json').ok).toBe(true);
    expect(resolveEndoWriteTarget('workspace/server-functions/custom/a.ts').ok).toBe(true);
  });

  it('takes component tools and writes away with Client Components', async () => {
    builders.clientComponents = false;
    expect(offered()).toEqual(FUNCTION_TOOLS);
    await expect(createRegistry().execute('draft_component_layout', {}, {} as never)).resolves.toMatchObject({ ok: false, error: 'builder_area_off' });
    expect(resolveEndoWriteTarget('workspace/designer/a.json').ok).toBe(false);
    expect(resolveEndoWriteTarget('workspace/server-functions/custom/a.ts').ok).toBe(true);
    await expect(applyOne({ id: '1', kind: 'component_layout_patch' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(applyOne({ id: '1', kind: 'file_patch', path: 'workspace/designer/a.json' })).rejects.toMatchObject({ statusCode: 403 });
  });

  it('takes function tools and writes away with Server Functions', async () => {
    builders.serverFunctions = false;
    expect(offered()).toEqual(COMPONENT_TOOLS);
    expect(createRegistry().listDefinitions().map((tool) => tool.name)).toContain('list_server_functions');
    expect(resolveEndoWriteTarget('workspace/server-functions/custom/a.ts').ok).toBe(false);
    expect(resolveEndoWriteTarget('workspace/designer/a.json').ok).toBe(true);
    await expect(applyOne({ id: '1', kind: 'function_source_patch' })).rejects.toMatchObject({ statusCode: 403 });
  });
});
