/**
 * Bookmarkable `?appendo=` launch for contextual AppEndO chat (CACL-Q8).
 * Payload is type + id only; title and prompt are resolved from culture on load.
 */

import {
  AI_CHAT_CONTEXT_ENTITY_TYPES,
  isAiChatContextEntityType,
  type AiChatContextEntityRef,
} from '../api/contracts/ai/chatContextEntity';

export const ENDO_LAUNCH_QUERY_PARAM = 'appendo';

const TOKEN_PATTERN = /^v1\.([a-z-]+)\.(\d+)$/;

export const encodeEndoLaunchDeepLinkToken = (ref: AiChatContextEntityRef): string | null => {
  if (!isAiChatContextEntityType(ref.type) || !Number.isInteger(ref.id) || ref.id <= 0) {
    return null;
  }
  return `v1.${ref.type}.${ref.id}`;
};

export const parseEndoLaunchDeepLinkToken = (
  raw: string | null | undefined,
): AiChatContextEntityRef | null => {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const match = TOKEN_PATTERN.exec(trimmed);
  if (!match) return null;
  const type = match[1];
  if (!isAiChatContextEntityType(type)) return null;
  if (!AI_CHAT_CONTEXT_ENTITY_TYPES.includes(type)) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { type, id };
};

export const parseEndoLaunchFromSearchParams = (
  params: URLSearchParams,
): AiChatContextEntityRef | null => parseEndoLaunchDeepLinkToken(params.get(ENDO_LAUNCH_QUERY_PARAM));

export const setEndoLaunchOnSearchParams = (
  params: URLSearchParams,
  ref: AiChatContextEntityRef | null,
): URLSearchParams => {
  const next = new URLSearchParams(params);
  const token = ref ? encodeEndoLaunchDeepLinkToken(ref) : null;
  if (token) {
    next.set(ENDO_LAUNCH_QUERY_PARAM, token);
  } else {
    next.delete(ENDO_LAUNCH_QUERY_PARAM);
  }
  return next;
};

export const buildHrefWithEndoLaunch = (
  pathnameAndSearch: string,
  ref: AiChatContextEntityRef | null,
): string => {
  const url = new URL(pathnameAndSearch, 'http://local');
  const next = setEndoLaunchOnSearchParams(url.searchParams, ref);
  const search = next.toString();
  return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
};