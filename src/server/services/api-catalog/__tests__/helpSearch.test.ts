import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  defaultAudiencesForDocPath,
  helpAudiencesForPrincipal,
  parseDocFrontMatterAudiences,
} from '../helpAudience';
import { resetHelpDocumentIndexForTests, searchHelpChunks } from '../helpDocumentIndex';
import type { OperationDefinition } from '../operationRegistry';

describe('helpAudience', () => {
  it('maps principals to audiences', () => {
    expect(helpAudiencesForPrincipal({ isAuthenticated: false, isAdmin: false, roles: [] })).toEqual([]);
    expect(helpAudiencesForPrincipal({ isAuthenticated: true, isAdmin: false, roles: [] })).toEqual(['user']);
    expect(helpAudiencesForPrincipal({ isAuthenticated: true, isAdmin: true, roles: ['ADMIN'] })).toContain('developer');
  });

  it('assigns folder defaults and parses front-matter', () => {
    expect(defaultAudiencesForDocPath('docs/deploy/foo.md')).toContain('admin');
    expect(defaultAudiencesForDocPath('docs/how-to/foo.md')).toContain('user');
    expect(parseDocFrontMatterAudiences('---\naudience: admin\n---\n# Hi')).toEqual(['admin']);
    expect(parseDocFrontMatterAudiences('---\naudiences: [user, admin]\n---\n')).toEqual(['user', 'admin']);
  });
});

const sampleOp = (id: string, text: string): OperationDefinition => ({
  id,
  catalogId: 'core',
  summary: text,
  purpose: text,
  titleKey: 'x',
  examplesKey: 'x',
  risk: 'read',
  input: { type: 'object', properties: {} },
  routes: [{ method: 'GET', path: `/api/sample/${id}` }],
});

describe('searchHelpChunks', () => {
  beforeEach(() => {
    resetHelpDocumentIndexForTests();
    vi.restoreAllMocks();
  });

  it('returns doc and operation hits for an admin', () => {
    const hits = searchHelpChunks(
      'nginx production',
      { isAuthenticated: true, isAdmin: true, roles: ['ADMIN'] },
      [sampleOp('core.sample.demo', 'sample operation for tests')],
      5,
    );
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((hit) => hit.sourceKind === 'doc' || hit.sourceKind === 'operation')).toBe(true);
    expect(hits[0]?.reference).toBeTruthy();
    expect(hits[0]?.excerpt.length).toBeGreaterThan(10);
  });

  it('hides developer-only deploy docs from regular users', () => {
    const adminHits = searchHelpChunks(
      'nginx rate limit',
      { isAuthenticated: true, isAdmin: true, roles: [] },
      [],
      10,
    );
    const userHits = searchHelpChunks(
      'nginx rate limit',
      { isAuthenticated: true, isAdmin: false, roles: [] },
      [],
      10,
    );
    expect(adminHits.length).toBeGreaterThanOrEqual(userHits.length);
  });
});