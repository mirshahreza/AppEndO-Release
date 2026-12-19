import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the base info routes (base-info.routes.ts). Base info is
 * the tree of shared vocabularies (statuses, cities, organization chart, …). Ids are dotted paths:
 * `100.2.1` is a child of `100.2`. Changes are `write`; delete is `destructive`.
 *
 * PUT /api/base-info/:id replaces every field (a field left out becomes empty), so
 * `core.baseInfo.update` reads the item first and sends it back with only the changed fields.
 */

const nodeId = {
  type: 'string',
  description: 'Base info id, a dotted path such as 100.2.1 (from core.baseInfo.tree, core.baseInfo.children or core.baseInfo.options).',
  minLength: 1,
  maxLength: 64,
} as const;

const listFilters = {
  root: { type: 'string', description: 'Only items under this id.', maxLength: 64 },
  includeInactive: { type: 'boolean', description: 'true to include items that are turned off.' },
  lang: { type: 'string', description: 'Culture for titles: us, ir or iq (default: the user culture).', maxLength: 8 },
} as const;

const editableFields = {
  title: { type: 'string', description: 'Title shown to users.', minLength: 1, maxLength: 400 },
  shortName: { type: 'string', description: 'Short machine name, such as draft or tehran.', maxLength: 100 },
  note: { type: 'string', description: 'Note.', maxLength: 2000 },
  viewOrder: { type: 'integer', description: 'Sort position among siblings.' },
  uiColor: { type: 'string', description: 'Color used for badges, such as #2563eb.', maxLength: 32 },
} as const;

const EDITABLE_KEYS = ['title', 'shortName', 'note', 'viewOrder', 'uiColor'] as const;

export const BASE_INFO_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.baseInfo.tree', {
    routes: [{ method: 'GET', path: '/api/base-info/tree' }],
    summary: 'Reads the base info tree, or the part under one id.',
    purpose: 'Find a vocabulary and its items (for example the Cities list) and their ids.',
    lookupFor: 'base info item',
    input: { type: 'object', properties: listFilters, additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'Items: id, parentId, title, shortName, isActive.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.baseInfo.children', {
    routes: [{ method: 'GET', path: '/api/base-info/children' }],
    summary: 'Lists the direct children of one base info item.',
    purpose: 'See the items of one vocabulary without loading the whole tree.',
    lookupFor: 'base info item',
    input: {
      type: 'object',
      properties: { parentId: { ...nodeId, description: 'Parent id; leave out for the top level.' }, ...listFilters },
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Children: id, title, shortName, isActive.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.baseInfo.options', {
    routes: [{ method: 'GET', path: '/api/base-info/options' }],
    summary: 'Lists base info items as a flat pick list.',
    purpose: 'Find an item by its title, for example to get the id of a status or a city.',
    lookupFor: 'base info item',
    input: { type: 'object', properties: listFilters, additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'Options: id, title.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.baseInfo.get', {
    routes: [{ method: 'GET', path: '/api/base-info/:id' }],
    summary: 'Reads one base info item with all its fields and its titles in every culture.',
    purpose: 'See an item before changing it.',
    input: { type: 'object', properties: { id: nodeId }, required: ['id'], additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'The item: id, parentId, title, shortName, note, viewOrder, isActive, uiColor, locales.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.baseInfo.create', {
    routes: [{ method: 'POST', path: '/api/base-info' }],
    summary: 'Adds an item under a parent; the id is made from the parent id.',
    purpose: 'Add a value to a vocabulary, for example a new city or a new status.',
    input: {
      type: 'object',
      properties: { parentId: { ...nodeId, description: 'Parent id.' }, ...editableFields },
      required: ['parentId', 'title'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'id', description: 'New item id.' }] },
    risk: 'write',
  }),
  coreOperation('core.baseInfo.update', {
    routes: [{ method: 'GET', path: '/api/base-info/:id' }, { method: 'PUT', path: '/api/base-info/:id' }],
    summary: 'Changes the title, short name, note, order or color of an item.',
    purpose: 'Rename or correct a vocabulary item. Fields left out keep their value.',
    input: {
      type: 'object',
      properties: { id: nodeId, ...editableFields },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = `/api/base-info/${encodeURIComponent(String(args.id))}`;
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const item = ((current.body as { items?: Record<string, unknown> } | null)?.items ?? {});
      const body: Record<string, unknown> = {
        title: item.title,
        shortName: item.shortName,
        viewOrder: item.viewOrder,
        note: item.note,
        metadata: item.metadata,
        value: item.value,
        isActive: item.isActive,
        uiColor: item.uiColor,
        uiHtml: item.uiHtml,
      };
      for (const key of EDITABLE_KEYS) {
        if (args[key] !== undefined) body[key] = args[key];
      }
      return dispatch({ method: 'PUT', path, body });
    },
  }),
  coreOperation('core.baseInfo.move', {
    routes: [{ method: 'POST', path: '/api/base-info/:id/move' }],
    summary: 'Moves an item before, after or inside another item.',
    purpose: 'Reorder a vocabulary or move an item to another parent. Moving to a new parent changes its id and its children\'s ids.',
    input: {
      type: 'object',
      properties: {
        id: nodeId,
        targetId: { ...nodeId, description: 'The item to move next to or into.' },
        position: { type: 'string', description: 'before, after or inside the target.', enum: ['before', 'after', 'inside'] },
      },
      required: ['id', 'targetId', 'position'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.baseInfo.setActive', {
    routes: [{ method: 'PATCH', path: '/api/base-info/:id/active' }],
    summary: 'Turns an item on or off.',
    purpose: 'Retire a vocabulary value without deleting it, or bring it back. A turned-off item is hidden from pick lists but kept.',
    input: {
      type: 'object',
      properties: { id: nodeId, isActive: { type: 'boolean', description: 'true to turn on, false to turn off.' } },
      required: ['id', 'isActive'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.baseInfo.delete', {
    routes: [{ method: 'DELETE', path: '/api/base-info/:id' }],
    summary: 'Deletes an item that has no children, with its scope memberships.',
    purpose: 'Remove a vocabulary value for good. Prefer core.baseInfo.setActive when records may still use it.',
    input: { type: 'object', properties: { id: nodeId }, required: ['id'], additionalProperties: false },
    risk: 'write',
    tags: ['destructive'],
  }),
];
