import {
  getBaseComponentGuide,
  listBaseComponentGuides,
  searchBaseComponentGuides,
} from '../../../../domain/base-components/usageAccess';
import type { NativeToolDefinition } from '../ToolRegistry';

export const GET_BASE_COMPONENT_GUIDE_TOOL_NAME = 'get_base_component_guide';

const MAX_MATCHES = 5;

export const getBaseComponentGuideTool: NativeToolDefinition = {
  name: GET_BASE_COMPONENT_GUIDE_TOOL_NAME,
  description: 'Reads the Base Components guide (Studio page base-components): which control fits a task, when to use or avoid it, its real props, look, behavior and accessibility rules. Call before drafting or changing any UI. Pass query to match a task (e.g. "pick one of 3 options"), componentId for one full guide, or nothing for the list of components.',
  group: 'standards',
  parameters: {
    type: 'object',
    properties: {
      componentId: { type: 'string', description: 'Component id from the list or a query result, e.g. choice-fields, grid, crud-set.' },
      query: { type: 'string', description: 'The task or data shape in English words, e.g. "delete confirm" or "trend over time".' },
    },
  },
  execute: async (args) => {
    const componentId = typeof args.componentId === 'string' ? args.componentId.trim() : '';
    const query = typeof args.query === 'string' ? args.query.trim() : '';

    if (componentId) {
      const guide = getBaseComponentGuide(componentId);
      return guide
        ? { ok: true, summary: `Loaded the Base Components guide for "${guide.label}".`, data: guide }
        : {
          ok: false,
          summary: `Base component "${componentId}" was not found. Call without arguments for the list of ids.`,
          error: 'component_not_found',
        };
    }

    if (query) {
      const matches = searchBaseComponentGuides(query, MAX_MATCHES);
      const count = matches.decisions.length + matches.components.length;
      return {
        ok: true,
        summary: count > 0
          ? `Found ${matches.decisions.length} decision row(s) and ${matches.components.length} component(s) for "${query}". Pass componentId for the full guide.`
          : `No base component matched "${query}". Call without arguments for the list.`,
        data: matches,
      };
    }

    const components = listBaseComponentGuides();
    return { ok: true, summary: `${components.length} base components.`, data: { components } };
  },
};
