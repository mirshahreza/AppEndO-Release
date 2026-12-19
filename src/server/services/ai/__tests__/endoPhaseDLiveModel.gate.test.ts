/**
 * EndO Phase D (#331) — live-model gate. Automated CI stays mock/fixture-based (EV-3).
 * Set `ENDO_LIVE_MODEL=1` locally when a provider API key is configured to run this check.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { aiManager } from '../../../../core/ai/AiManager';
import { SETTINGS_PATH } from '../../../config/settingsFile';
import { ensureControlPlaneInitialized, resetControlPlaneInitState } from '../../../db/controlPlaneInit';
import { ensureAiSettings } from '../../../db/aiSettingsStore';
import { hydrateAiSettingsSecrets } from '../../../domain/security/credentialVault/platformSettingsSecrets';
import { bootstrapPlatformSettingsCaches } from '../../settings/bootstrapPlatformSettings';

const liveEnabled = process.env.ENDO_LIVE_MODEL === '1';

describe.runIf(liveEnabled)('EndO Phase D1 — live provider smoke', () => {
  // Load the saved AI settings and the provider key from the vault, as server boot does.
  beforeAll(async () => {
    resetControlPlaneInitState();
    await ensureControlPlaneInitialized(SETTINGS_PATH, { ensureSchema: false });
    await bootstrapPlatformSettingsCaches(SETTINGS_PATH);
    aiManager.reloadFromSettings(await hydrateAiSettingsSecrets(ensureAiSettings(SETTINGS_PATH)));
  }, 120_000);

  it('processChat succeeds against the configured default model', async () => {
    const settings = aiManager.getSettings();
    expect(settings?.enabled).toBe(true);
    const text = await aiManager.processChat(
      [{ role: 'user', content: 'Reply with exactly: ENDO_LIVE_OK' }],
      settings?.defaultModelId,
      'You are a test harness.',
    );
    expect(text.trim()).toContain('ENDO_LIVE_OK');
  }, 120_000);
});

describe.skipIf(liveEnabled)('EndO Phase D1 — live provider smoke (skipped)', () => {
  it('documents the local gate — export ENDO_LIVE_MODEL=1 when EV-3 is resolved', () => {
    expect(process.env.ENDO_LIVE_MODEL).not.toBe('1');
  });
});