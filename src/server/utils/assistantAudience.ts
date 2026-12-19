import type { Request } from 'express';
import { resolveAssistantAudience, type AssistantAudienceScope } from '../../shared/api/contracts/ai/assistantAudience';

type AudienceRequest = Pick<Request, 'body' | 'headers'>;

/**
 * #31 decision 26 — the audience of a chat request, from the portal it comes from: the chat's
 * page path (`pageContext.path`) and the page the browser sent it from (Referer). Any other field
 * of the body (an `audience` flag, for instance) is never read.
 */
export const resolveRequestAssistantAudience = (req: AudienceRequest): AssistantAudienceScope => {
  const pageContext = (req.body as { pageContext?: unknown } | undefined)?.pageContext;
  const pagePath = pageContext && typeof pageContext === 'object' && typeof (pageContext as { path?: unknown }).path === 'string'
    ? (pageContext as { path: string }).path
    : null;
  const referer = req.headers?.referer;
  return resolveAssistantAudience({ pagePath, refererPath: typeof referer === 'string' ? referer : null });
};
