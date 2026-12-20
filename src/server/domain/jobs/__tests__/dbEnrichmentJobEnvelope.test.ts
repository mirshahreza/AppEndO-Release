import { describe, expect, it } from 'vitest';
import { buildDbEnrichmentJobPayload, parseDbEnrichmentJobPayload } from '../jobRepository';

describe('DB enrichment job envelope (build → parse)', () => {
  const baseInput = {
    runId: 7,
    dataSourceId: 'ds_default_local',
    scope: 'FULL' as const,
    mode: 'full' as const,
    modelId: 'openai-gpt-5-4',
  };

  it('round-trips a real envelope through build → parse unchanged', () => {
    const payload = buildDbEnrichmentJobPayload(baseInput);
    const parsed = parseDbEnrichmentJobPayload(payload);

    expect(parsed).not.toBeNull();
    expect(parsed?.runId).toBe(7);
    expect(parsed?.dataSourceId).toBe('ds_default_local');
    expect(parsed?.scope).toBe('FULL');
    expect(parsed?.mode).toBe('full');
    expect(parsed?.modelId).toBe('openai-gpt-5-4');
    expect(parsed?.title).toBe('DB enrichment for ds_default_local');
  });

  it('carries a TABLES scope with its table list through the round trip', () => {
    const payload = buildDbEnrichmentJobPayload({
      runId: 3,
      dataSourceId: 'ds-1',
      scope: 'TABLES',
      mode: 'incremental',
      tables: ['base_users', 'base_user_profiles'],
    });
    const parsed = parseDbEnrichmentJobPayload(payload);

    expect(parsed?.scope).toBe('TABLES');
    expect(parsed?.tables).toEqual(['base_users', 'base_user_profiles']);
  });

  it('carries an ORGANIZE scope (#112 Phase 4: domains and glossary only)', () => {
    const parsed = parseDbEnrichmentJobPayload(buildDbEnrichmentJobPayload({
      runId: 4,
      dataSourceId: 'ds-1',
      scope: 'ORGANIZE',
      mode: 'incremental',
    }));

    expect(parsed?.scope).toBe('ORGANIZE');
  });

  it('carries a TRANSLATE scope with its language (#112 Phase 4: export translations)', () => {
    const parsed = parseDbEnrichmentJobPayload(buildDbEnrichmentJobPayload({
      runId: 5,
      dataSourceId: 'ds-1',
      scope: 'TRANSLATE',
      mode: 'incremental',
      language: 'fa',
    }));
    expect(parsed).toMatchObject({ scope: 'TRANSLATE', language: 'fa' });
    expect(parseDbEnrichmentJobPayload(JSON.stringify({ runId: 5, dataSourceId: 'ds-1', scope: 'TRANSLATE', language: 'de' }))?.language).toBeUndefined();
  });

  it('rejects a payload missing runId/dataSourceId', () => {
    expect(parseDbEnrichmentJobPayload(JSON.stringify({ scope: 'FULL' }))).toBeNull();
    expect(parseDbEnrichmentJobPayload(null)).toBeNull();
    expect(parseDbEnrichmentJobPayload('not json')).toBeNull();
  });

  it('defaults an invalid scope to "FULL" rather than crashing', () => {
    const parsed = parseDbEnrichmentJobPayload(JSON.stringify({
      runId: 1, dataSourceId: 'ds-1', scope: 'not-a-real-scope',
    }));
    expect(parsed?.scope).toBe('FULL');
    expect(parsed?.mode).toBe('incremental');
  });
});
