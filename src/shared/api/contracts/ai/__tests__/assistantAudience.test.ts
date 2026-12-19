import { describe, expect, it } from 'vitest';
import {
  audienceOfPagePath,
  capabilityScopeForAudience,
  createStudioLinkStreamGuard,
  operationSourceForAudience,
  operationVisibleToAudience,
  parseAssistantAudienceScope,
  PRODUCT_AUDIENCE_PACK_IDS,
  resolveAssistantAudience,
  STUDIO_AUDIENCE_SCOPE,
  stripStudioLinks,
  stripStudioLinksDeep,
  toolAllowedForAudience,
  type AssistantAudienceScope,
} from '../assistantAudience';
import type { OperationSource } from '../../api-catalog/types';

/** #31 decision 26 — assistant audiences: Studio vs product portal. */

const PRODUCT: AssistantAudienceScope = { audience: 'product', portal: 'shop' };

describe('audience resolution', () => {
  it('maps Studio paths (with or without culture, and the preview portal) to Studio', () => {
    for (const path of ['/studio/users', '/us/studio/settings?x=1', '/ir/studio', '/us/component-alone/x', 'https://app.example.com/us/studio/data']) {
      expect(audienceOfPagePath(path), path).toEqual(STUDIO_AUDIENCE_SCOPE);
    }
  });

  it('maps a product portal path to product with its portal segment', () => {
    expect(audienceOfPagePath('/us/shop/orders/list')).toEqual({ audience: 'product', portal: 'shop' });
    expect(audienceOfPagePath('/shop/orders')).toEqual({ audience: 'product', portal: 'shop' });
    expect(audienceOfPagePath('https://app.example.com/iq/shop/orders#x')).toEqual({ audience: 'product', portal: 'shop' });
  });

  it('knows nothing from an empty, root or culture-only path', () => {
    for (const path of ['', '/', '/us', '/us/', undefined, null]) {
      expect(audienceOfPagePath(path as string | undefined)).toBeNull();
    }
  });

  it('product wins over Studio, so a product page cannot claim Studio with its page path', () => {
    expect(resolveAssistantAudience({ pagePath: '/us/studio/users', refererPath: 'https://app.example.com/us/shop/orders' }))
      .toEqual({ audience: 'product', portal: 'shop' });
    expect(resolveAssistantAudience({ pagePath: '/us/shop/orders', refererPath: 'https://app.example.com/us/studio/users' }))
      .toEqual({ audience: 'product', portal: 'shop' });
  });

  it('is Studio when both are Studio or nothing is known', () => {
    expect(resolveAssistantAudience({ pagePath: '/us/studio/users', refererPath: 'https://app.example.com/us/studio/users' })).toEqual(STUDIO_AUDIENCE_SCOPE);
    expect(resolveAssistantAudience({})).toEqual(STUDIO_AUDIENCE_SCOPE);
  });

  it('reads a saved audience back, anything unknown being Studio', () => {
    expect(parseAssistantAudienceScope({ audience: 'product', portal: 'shop' })).toEqual(PRODUCT);
    expect(parseAssistantAudienceScope({ audience: 'product' })).toEqual({ audience: 'product', portal: null });
    expect(parseAssistantAudienceScope({ audience: 'admin' })).toEqual(STUDIO_AUDIENCE_SCOPE);
    expect(parseAssistantAudienceScope(undefined)).toEqual(STUDIO_AUDIENCE_SCOPE);
  });
});

describe('tools by audience', () => {
  it('Studio allows every tool, native or MCP', () => {
    expect(toolAllowedForAudience(STUDIO_AUDIENCE_SCOPE, 'query_readonly', 'native')).toBe(true);
    expect(toolAllowedForAudience(undefined, 'draft_file_patch', 'native')).toBe(true);
    expect(toolAllowedForAudience(STUDIO_AUDIENCE_SCOPE, 'any_mcp_tool', 'mcp')).toBe(true);
  });

  it('product allows the product tools only, and no external MCP tool', () => {
    for (const name of ['find_operations', 'offer_form', 'run_operation', 'find_verified_queries', 'query_dashboard_domain', 'remember_for_me', 'ask_clarifying_question']) {
      expect(toolAllowedForAudience(PRODUCT, name, 'native'), name).toBe(true);
    }
    for (const name of ['read_file', 'search_codebase', 'draft_file_patch', 'draft_component_layout', 'query_readonly', 'describe_schema', 'data_api_try', 'read_memory', 'write_memory', 'get_project_standards', 'list_server_functions', 'git_commit', 'get_openapi_spec', 'delegate_research']) {
      expect(toolAllowedForAudience(PRODUCT, name, 'native'), name).toBe(false);
    }
    expect(toolAllowedForAudience(PRODUCT, 'find_operations', 'mcp')).toBe(false);
  });

  it('a product run keeps only the packs that hold a product tool, and no MCP server', () => {
    expect(PRODUCT_AUDIENCE_PACK_IDS).toEqual(expect.arrayContaining(['appendo-openapi', 'appendo-context', 'appendo-data']));
    expect(PRODUCT_AUDIENCE_PACK_IDS).not.toContain('appendo-files');
    const scope = { packIds: ['appendo-files', 'appendo-openapi', 'appendo-designer', 'appendo-memory'] as const, mcpServerIds: ['github'] };
    expect(capabilityScopeForAudience({ packIds: [...scope.packIds], mcpServerIds: scope.mcpServerIds }, PRODUCT))
      .toEqual({ packIds: ['appendo-openapi'], mcpServerIds: [] });
    expect(capabilityScopeForAudience({ packIds: [...scope.packIds], mcpServerIds: scope.mcpServerIds }, STUDIO_AUDIENCE_SCOPE).mcpServerIds).toEqual(['github']);
  });
});

describe('operations by audience', () => {
  it('product sees package and runtime operations and the user areas of core, never Studio-only core areas', () => {
    expect(operationVisibleToAudience({ id: 'shop.orders.create', catalogId: 'shop' }, PRODUCT)).toBe(true);
    expect(operationVisibleToAudience({ id: 'data.orders.list', catalogId: 'runtime' }, PRODUCT)).toBe(true);
    for (const id of ['core.inbox.list', 'core.workItems.complete', 'core.notifications.list', 'core.profile.get', 'core.myMemory.list']) {
      expect(operationVisibleToAudience({ id, catalogId: 'core' }, PRODUCT), id).toBe(true);
    }
    for (const id of ['core.users.create', 'core.settings.messaging', 'core.components.save', 'core.serverFunctions.list', 'core.dataSources.pivot', 'core.workflowDesign.save', 'core.platform.restart']) {
      expect(operationVisibleToAudience({ id, catalogId: 'core' }, PRODUCT), id).toBe(false);
      expect(operationVisibleToAudience({ id, catalogId: 'core' }, STUDIO_AUDIENCE_SCOPE), id).toBe(true);
    }
  });

  it('keeps a source only when it is in the same product portal', () => {
    const shopForm: OperationSource = { kind: 'form', portal: 'shop', pageKey: 'orders', path: '/shop/orders', formLabel: 'New order' };
    const studioPage: OperationSource = { kind: 'page', portal: 'studio', pageKey: 'orders', path: '/studio/orders' };
    const otherPortal: OperationSource = { kind: 'form', portal: 'crm', pageKey: 'leads', path: '/crm/leads' };
    expect(operationSourceForAudience(shopForm, PRODUCT)).toEqual(shopForm);
    expect(operationSourceForAudience(studioPage, PRODUCT)).toBeUndefined();
    expect(operationSourceForAudience(otherPortal, PRODUCT)).toBeUndefined();
    expect(operationSourceForAudience(shopForm, { audience: 'product', portal: null })).toBeUndefined();
    expect(operationSourceForAudience(studioPage, STUDIO_AUDIENCE_SCOPE)).toEqual(studioPage);
  });
});

describe('Studio link guard', () => {
  it('keeps the text of a Markdown link to Studio and drops the target', () => {
    expect(stripStudioLinks('Open [the users list](/us/studio/users) to add one.', PRODUCT)).toBe('Open the users list to add one.');
    expect(stripStudioLinks('See [settings](https://app.example.com/studio/settings?tab=a "Settings").', PRODUCT)).toBe('See settings.');
  });

  it('drops bare Studio URLs and paths, keeping the sentence punctuation', () => {
    expect(stripStudioLinks('Go to /us/studio/data-studio/models.', PRODUCT)).toBe('Go to .');
    expect(stripStudioLinks('Link: https://app.example.com/studio/users, then save', PRODUCT)).toBe('Link: , then save');
    expect(stripStudioLinks('`/studio/settings`', PRODUCT)).toBe('``');
    expect(stripStudioLinks('<a href="/studio/x">x</a>', PRODUCT)).toBe('<a href="">x</a>');
  });

  it('rewrites a nested page of the same product portal to the portal path', () => {
    expect(stripStudioLinks('[orders](/us/studio/shop/orders/list)', PRODUCT)).toBe('[orders](/us/shop/orders/list)');
    expect(stripStudioLinks('at /studio/shop/orders now', PRODUCT)).toBe('at /shop/orders now');
  });

  it('leaves product links, words like studios, and Studio-audience text alone', () => {
    const text = 'Open [orders](/us/shop/orders) or ~/orders/list; our studios are open.';
    expect(stripStudioLinks(text, PRODUCT)).toBe(text);
    expect(stripStudioLinks('Open [users](/us/studio/users)', STUDIO_AUDIENCE_SCOPE)).toBe('Open [users](/us/studio/users)');
  });

  it('cleans every string inside a value (tool results, form offers)', () => {
    const result = { ok: true, summary: 'See /studio/users', data: { items: [{ source: { path: '/us/studio/orders' } }], count: 2 } };
    expect(stripStudioLinksDeep(result, PRODUCT)).toEqual({ ok: true, summary: 'See ', data: { items: [{ source: { path: '' } }], count: 2 } });
    expect(stripStudioLinksDeep(result, STUDIO_AUDIENCE_SCOPE)).toBe(result);
  });

  it('catches a Studio link split across streamed deltas', () => {
    const guard = createStudioLinkStreamGuard(PRODUCT);
    const deltas = ['Open [the user', 's list](/us/stu', 'dio/users) and', ' go to /stu', 'dio/settings now.'];
    const out = deltas.map((delta) => guard.push(delta)).join('') + guard.flush();
    expect(out).toBe('Open the users list and go to  now.');
  });

  it('does not hold plain text or a closed bracket for long', () => {
    const guard = createStudioLinkStreamGuard(PRODUCT);
    expect(guard.push('Step [1] done, next ')).toBe('Step [1] done, next ');
    expect(guard.flush()).toBe('');
    const studio = createStudioLinkStreamGuard(STUDIO_AUDIENCE_SCOPE);
    expect(studio.push('/studio/x')).toBe('/studio/x');
  });
});
