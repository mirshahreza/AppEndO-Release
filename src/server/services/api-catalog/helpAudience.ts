import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';

/** #321 phase 3 — who may see a help chunk in search_help results. */
export type HelpAudience = 'user' | 'admin' | 'developer';

const ALL_AUDIENCES: readonly HelpAudience[] = ['user', 'admin', 'developer'];

export const helpAudiencesForPrincipal = (principal: FunctionDocAccessPrincipal): HelpAudience[] => {
  if (!principal.isAuthenticated) return [];
  if (principal.isAdmin) return [...ALL_AUDIENCES];
  return ['user'];
};

const normalizePath = (relativePath: string): string => relativePath.replace(/\\/g, '/').replace(/^\.\/+/, '');

/** Folder defaults from #321 (front-matter `audience` / `audiences` overrides when present). */
export const defaultAudiencesForDocPath = (relativePath: string): HelpAudience[] => {
  const path = normalizePath(relativePath).toLowerCase();
  if (path.startsWith('docs/archive/')) return [];
  if (path.startsWith('docs/deploy/') || path.startsWith('docs/release/')) return ['admin', 'developer'];
  if (path.startsWith('docs/standards/') || path.startsWith('docs/architecture/')) return ['developer'];
  if (path.startsWith('docs/ai/') || path.startsWith('docs/endo/')) return ['developer'];
  if (path.startsWith('docs/how-to/') || path.startsWith('docs/guides/')) return ['user', 'admin'];
  if (path.startsWith('docs/packages/')) return ['user', 'admin'];
  return ['user', 'admin'];
};

export const defaultAudiencesForCultureKey = (key: string): HelpAudience[] => {
  const lower = key.toLowerCase();
  if (lower.startsWith('settings.') || lower.includes('.settings.')) return ['admin'];
  if (lower.startsWith('studio.') || lower.startsWith('componentdesigner.')) return ['developer'];
  if (lower.startsWith('deploy.') || lower.includes('nginx')) return ['admin', 'developer'];
  return ['user', 'admin'];
};

export const parseDocFrontMatterAudiences = (markdown: string): HelpAudience[] | null => {
  if (!markdown.startsWith('---')) return null;
  const end = markdown.indexOf('\n---', 3);
  if (end < 0) return null;
  const block = markdown.slice(3, end);
  const allowed = new Set<HelpAudience>(ALL_AUDIENCES);
  const audiences: HelpAudience[] = [];
  for (const line of block.split('\n')) {
    const audienceMatch = line.match(/^\s*audiences?\s*:\s*\[([^\]]*)\]\s*$/i);
    if (audienceMatch) {
      for (const part of audienceMatch[1].split(',')) {
        const token = part.trim().replace(/['"]/g, '') as HelpAudience;
        if (allowed.has(token)) audiences.push(token);
      }
      return audiences.length > 0 ? audiences : null;
    }
    const singleMatch = line.match(/^\s*audiences?\s*:\s*(\w+)\s*$/i);
    if (singleMatch) {
      const token = singleMatch[1].toLowerCase() as HelpAudience;
      if (allowed.has(token)) return [token];
    }
  }
  return null;
};

export const chunkVisibleToPrincipal = (
  chunkAudiences: readonly HelpAudience[],
  principal: FunctionDocAccessPrincipal,
): boolean => {
  const allowed = helpAudiencesForPrincipal(principal);
  if (allowed.length === 0) return false;
  return chunkAudiences.some((audience) => allowed.includes(audience));
};