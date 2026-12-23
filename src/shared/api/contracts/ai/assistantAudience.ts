import { BUILT_IN_CATALOG_ID, type OperationSource } from '../api-catalog/types';
import {
  AI_CAPABILITY_PACK_CATALOG,
  type AiAgentCapabilityScope,
  type AiCapabilityPackId,
} from './capabilityPacks';
import { COMPONENT_ALONE_PORTAL_SEGMENT, STUDIO_PORTAL_SEGMENT } from '../platform/mountConstants';

/**
 * #31 decision 26 — who the assistant is talking to. `studio`: developers and admins in Studio
 * (today's full assistant). `product`: users of an installed product portal, who get operations
 * and data questions only: no coding tools, raw SQL, Designer or workspace memory, and never a
 * link into Studio, whatever their role (audience AND role).
 *
 * The server decides the audience from the portal the chat comes from (`resolveAssistantAudience`);
 * a flag sent by the client is never read.
 */
export type AssistantAudience = 'studio' | 'product';

/** The audience of one run, with the product portal segment it runs in (product audience only). */
export type AssistantAudienceScope = {
  audience: AssistantAudience;
  /** Product portal segment (`orders` for `/us/orders/...`); null when not known. */
  portal?: string | null;
  /** #242 — the agent this chat started with; set by the server only. Missing: the portal's agent. */
  agentKey?: string;
};

export const STUDIO_AUDIENCE_SCOPE: AssistantAudienceScope = { audience: 'studio' };

export const isProductAudience = (scope: AssistantAudienceScope | null | undefined): boolean => scope?.audience === 'product';

/** Two lower-case letters: a culture prefix (`/us/...`, `/ir/...`), as in `resolveCurrentPortalBase`. */
const CULTURE_SEGMENT = /^[a-z]{2}$/;

const STUDIO_SEGMENTS = new Set<string>([STUDIO_PORTAL_SEGMENT, COMPONENT_ALONE_PORTAL_SEGMENT]);

type PathPortal = { culture: string | null; portal: string } | null;

/** `/us/orders/list?x=1` → culture `us`, portal `orders`. Null for `/`, `/us` or an empty path. */
const portalOfPath = (path: string | null | undefined): PathPortal => {
  if (typeof path !== 'string') return null;
  let pathname = path.trim();
  if (!pathname) return null;
  if (/^https?:\/\//i.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      return null;
    }
  }
  const segments = (pathname.split(/[?#]/)[0] ?? '').split('/').filter(Boolean).map((segment) => segment.toLowerCase());
  const culture = segments.length > 0 && CULTURE_SEGMENT.test(segments[0]!) ? segments[0]! : null;
  const portal = segments[culture ? 1 : 0];
  if (!portal || portal === 'api') return null;
  return { culture, portal };
};

/** The audience one page path stands for: Studio (and its preview portal), a product portal, or unknown. */
export const audienceOfPagePath = (path: string | null | undefined): AssistantAudienceScope | null => {
  const found = portalOfPath(path);
  if (!found) return null;
  if (STUDIO_SEGMENTS.has(found.portal)) return STUDIO_AUDIENCE_SCOPE;
  return { audience: 'product', portal: found.portal };
};

/**
 * The run's audience from where the chat comes from: the chat's page path and the page the
 * browser sent the request from (Referer). Product wins when either says product, so a product
 * page cannot get the Studio assistant by sending a Studio path. Nothing known → Studio
 * (requests with no page: inbound MCP, jobs started before audiences).
 */
export const resolveAssistantAudience = (input: {
  pagePath?: string | null;
  refererPath?: string | null;
}): AssistantAudienceScope => {
  const fromPage = audienceOfPagePath(input.pagePath);
  const fromReferer = audienceOfPagePath(input.refererPath);
  if (fromPage?.audience === 'product') return fromPage;
  if (fromReferer?.audience === 'product') return fromReferer;
  return STUDIO_AUDIENCE_SCOPE;
};

/** A saved audience (job envelope, paused run), read back; anything else is Studio. */
export const parseAssistantAudienceScope = (value: unknown): AssistantAudienceScope => {
  if (!value || typeof value !== 'object') return STUDIO_AUDIENCE_SCOPE;
  const record = value as Record<string, unknown>;
  if (record.audience !== 'product') return STUDIO_AUDIENCE_SCOPE;
  return {
    audience: 'product',
    portal: typeof record.portal === 'string' && record.portal.trim() ? record.portal.trim() : null,
    ...(typeof record.agentKey === 'string' && record.agentKey ? { agentKey: record.agentKey } : {}),
  };
};

// ─── Tools by audience ────────────────────────────────────────────────────────────────────────

/**
 * The one table of what the product audience may use. Studio audience: every tool its packs,
 * mode and role allow (unchanged). Product audience: only these built-in tools, even for ADMIN
 * and DEVELOPER; external MCP servers are left out too. Everything else (files, code search,
 * git, standards, Designer, server functions, jobs, packages, cache, OpenAPI specs, workflow
 * actions, web/HTTP, raw SQL and schema tools, workspace memory, delegation) stays in Studio.
 */
export const PRODUCT_AUDIENCE_TOOL_NAMES: readonly string[] = [
  // Operations: do things in the app as the user, and their forms.
  'find_operations',
  'offer_form',
  'run_operation',
  // Skills of installed packages: how to do a whole job with those operations (#242).
  'find_skills',
  'use_skill',
  // Work without the user there: only a card, the user starts it (#243).
  'propose_background_task',
  // Data questions through user-scoped layers: verified answers and dashboard pivots.
  'find_verified_queries',
  'query_dashboard_domain',
  // Product help.
  'search_help',
  // The user's own memory.
  'remember_for_me',
  'forget_for_me',
  // Conversation helpers.
  'ask_clarifying_question',
  'update_todo_list',
  'get_page_context',
  'summarize_context',
  'prune_tool_observations',
];

const PRODUCT_AUDIENCE_TOOL_NAME_SET = new Set(PRODUCT_AUDIENCE_TOOL_NAMES);

/** Whether a tool may be listed and run for the audience. `source` is where the tool comes from. */
export const toolAllowedForAudience = (
  scope: AssistantAudienceScope | null | undefined,
  toolName: string,
  source: 'native' | 'mcp',
): boolean => {
  if (!isProductAudience(scope)) return true;
  return source === 'native' && PRODUCT_AUDIENCE_TOOL_NAME_SET.has(toolName);
};

/** Built-in packs that hold at least one product tool. */
export const PRODUCT_AUDIENCE_PACK_IDS: readonly AiCapabilityPackId[] = AI_CAPABILITY_PACK_CATALOG
  .filter((pack) => pack.toolNames.some((name) => PRODUCT_AUDIENCE_TOOL_NAME_SET.has(name)))
  .map((pack) => pack.id);

/** A run's capability scope for the audience: product keeps only product packs and no external MCP server. */
export const capabilityScopeForAudience = (
  scope: AiAgentCapabilityScope,
  audience: AssistantAudienceScope | null | undefined,
): AiAgentCapabilityScope => {
  if (!isProductAudience(audience)) return scope;
  return { packIds: scope.packIds.filter((id) => PRODUCT_AUDIENCE_PACK_IDS.includes(id)), mcpServerIds: [] };
};

export const PRODUCT_AUDIENCE_TOOL_REFUSAL = 'This tool is for Studio. In a product portal the assistant helps with operations and data questions only; building or changing the app is done in Studio by a developer.';

// ─── Operations by audience ───────────────────────────────────────────────────────────────────

/**
 * Areas of the built-in `core` catalog a product user may reach (`core.<area>.<action>`): their
 * own inbox, work, messages, notifications, profile, feedback, documents, memory and verified answers.
 * Every other core area (users and roles, settings, Designer, data builders, server functions,
 * jobs, logs, workflow design, platform admin, ...) is Studio-only.
 */
export const PRODUCT_AUDIENCE_CORE_OPERATION_AREAS: readonly string[] = [
  'inbox',
  'workItems',
  'workflowRuns',
  'messages',
  'notifications',
  'profile',
  'feedback',
  'myMemory',
  'myGrants',
  'myMcpClients',
  'mySchedules',
  'documents',
  'verifiedQueries',
  'about',
];

const PRODUCT_CORE_AREA_SET = new Set(PRODUCT_AUDIENCE_CORE_OPERATION_AREAS);

/**
 * The one rule for operations by audience. Studio: every operation the user may run. Product:
 * operations of installed packages and APIs made at runtime (data and record operations) and the
 * product-user areas of the core catalog; never the Studio-only core areas. Role and Function
 * Access checks still apply on top.
 */
export const operationVisibleToAudience = (
  operation: { id: string; catalogId: string },
  scope: AssistantAudienceScope | null | undefined,
): boolean => {
  if (!isProductAudience(scope)) return true;
  if (operation.catalogId !== BUILT_IN_CATALOG_ID) return true;
  const area = operation.id.split('.')[1] ?? '';
  return PRODUCT_CORE_AREA_SET.has(area);
};

/**
 * The page or form an operation comes from, as the audience may see it. In a product portal only
 * a source in that same portal is kept; a Studio page or another portal's page is dropped (the
 * operation still runs in chat, but no link and no form leave the portal).
 */
export const operationSourceForAudience = (
  source: OperationSource | undefined,
  scope: AssistantAudienceScope | null | undefined,
): OperationSource | undefined => {
  if (!source || !isProductAudience(scope)) return source;
  if (!scope?.portal) return undefined;
  return source.portal.toLowerCase() === scope.portal.toLowerCase() ? source : undefined;
};

// ─── No Studio links in a product portal ─────────────────────────────────────────────────────

/** A Studio URL or path: optional origin, optional culture, `studio`, then the rest. */
const STUDIO_TARGET = String.raw`(?:https?:\/\/[^\s/"'\`<>()]+)?\/(?:([a-z]{2})\/)?studio(?=$|[/?#\s"'\`<>()\[\].,;:!])[^\s"'\`<>()\[\]]*`;

const MARKDOWN_STUDIO_LINK = new RegExp(String.raw`\[([^\]\n]*)\]\(\s*<?(${STUDIO_TARGET})>?(?:\s+"[^"]*")?\s*\)`, 'gi');

const BARE_STUDIO_TARGET = new RegExp(String.raw`(^|[\s("'\`<\[=])(${STUDIO_TARGET})`, 'gi');

const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/**
 * The product-portal target of a Studio link, when there is one: a nested product page
 * (`/studio/<portal>/rest`) of the portal the user is in becomes `/<culture>/<portal>/rest`.
 */
const productTargetOf = (target: string, scope: AssistantAudienceScope): string | null => {
  if (!scope.portal) return null;
  const pathname = target.replace(/^https?:\/\/[^/]+/i, '');
  const segments = pathname.split('/').filter(Boolean);
  const culture = segments.length > 0 && CULTURE_SEGMENT.test(segments[0]!) && segments[1]?.toLowerCase() === STUDIO_PORTAL_SEGMENT
    ? segments[0]!
    : null;
  const afterStudio = segments.slice(culture ? 2 : 1);
  if (afterStudio[0]?.toLowerCase() !== scope.portal.toLowerCase()) return null;
  return `/${[...(culture ? [culture] : []), ...afterStudio].join('/')}`;
};

/**
 * #31 decision 26 — removes Studio links from what the assistant sends in a product portal: a
 * Markdown link keeps its text, a bare URL or path is dropped, and a link to a page of this same
 * product portal is rewritten to the portal's own path. Studio audience: the text unchanged.
 */
export const stripStudioLinks = (text: string, scope: AssistantAudienceScope | null | undefined): string => {
  if (!isProductAudience(scope) || !text || !/studio/i.test(text)) return text;
  const productScope = scope as AssistantAudienceScope;
  const withLinks = text.replace(MARKDOWN_STUDIO_LINK, (_match, label: string, target: string) => {
    const rewritten = productTargetOf(target, productScope);
    return rewritten ? `[${label}](${rewritten})` : label;
  });
  return withLinks.replace(BARE_STUDIO_TARGET, (_match, lead: string, target: string) => {
    const trailing = target.match(TRAILING_PUNCTUATION)?.[0] ?? '';
    const core = trailing ? target.slice(0, -trailing.length) : target;
    const rewritten = productTargetOf(core, productScope);
    return `${lead}${rewritten ?? ''}${trailing}`;
  });
};

/** `stripStudioLinks` on every string inside a value (tool results, form offers, stream events). */
export const stripStudioLinksDeep = <T>(value: T, scope: AssistantAudienceScope | null | undefined): T => {
  if (!isProductAudience(scope)) return value;
  const walk = (item: unknown): unknown => {
    if (typeof item === 'string') return stripStudioLinks(item, scope);
    if (Array.isArray(item)) return item.map(walk);
    if (item && typeof item === 'object' && Object.getPrototypeOf(item) === Object.prototype) {
      return Object.fromEntries(Object.entries(item as Record<string, unknown>).map(([key, entry]) => [key, walk(entry)]));
    }
    return item;
  };
  return walk(value) as T;
};

/** Longest text a stream guard holds back while it waits for a link to end. */
const STREAM_HOLD_MAX_CHARS = 2_000;

/** `tail` starts at a `[`: true while it can still become a whole Markdown link. */
const linkMayStillBeOpen = (tail: string): boolean => {
  const close = tail.indexOf(']');
  if (close < 0 || close === tail.length - 1) return true;
  return tail[close + 1] === '(' && tail.indexOf(')', close) < 0;
};

/**
 * The link guard for streamed text: text is passed on up to the last point where no link can be
 * cut in half (whitespace outside an open `[...]`), so a Studio link split over two deltas is
 * still caught. `flush` hands over what is held at the end of the stream.
 */
export const createStudioLinkStreamGuard = (scope: AssistantAudienceScope | null | undefined) => {
  let held = '';
  const product = isProductAudience(scope);
  return {
    push(delta: string): string {
      if (!product) return delta;
      held += delta;
      let cut = Math.max(held.lastIndexOf(' '), held.lastIndexOf('\n'), held.lastIndexOf('\t')) + 1;
      const openBracket = held.lastIndexOf('[');
      if (openBracket >= 0 && openBracket < cut && linkMayStillBeOpen(held.slice(openBracket))) cut = openBracket;
      if (held.length > STREAM_HOLD_MAX_CHARS) cut = held.length;
      if (cut <= 0) return '';
      const ready = held.slice(0, cut);
      held = held.slice(cut);
      return stripStudioLinks(ready, scope);
    },
    flush(): string {
      const rest = held;
      held = '';
      return product ? stripStudioLinks(rest, scope) : rest;
    },
  };
};

// ─── Prompt ──────────────────────────────────────────────────────────────────────────────────

/** The product-audience system block: always there, whatever agent answers (its identity is in its definition). */
export const PRODUCT_AUDIENCE_RULES = [
  '## Product portal assistant',
  'You help with operations and data questions only: find what the app can do with find_operations, offer its form with offer_form when it has one, run it with run_operation, and answer data questions with find_verified_queries, operations and dashboard queries. Use search_help for how-to questions.',
  'For a whole job, such as a report, a routine or work on a schedule, call find_skills first. When a skill fits, open it with use_skill and follow it, and name it as skillId when you propose the job for later.',
  'You have no coding, design, database or Studio tools here. When the user asks to build or change the app (pages, forms, fields, code, reports, settings), say that this is done in Studio by a developer — do not give a link, path or steps for Studio.',
  'Never link or point to Studio (/studio or any URL under it). Links you give stay inside this portal.',
  'Reply in the user\'s language, short and plain.',
].join('\n');
