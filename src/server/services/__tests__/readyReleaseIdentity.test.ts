import { describe, expect, it } from 'vitest';
import { readyReleaseIdentityFromPayload } from '../readyReleaseIdentity';

describe('readyReleaseIdentityFromPayload', () => {
  it('maps the About dialog fields onto /api/ready', () => {
    expect(readyReleaseIdentityFromPayload({
      success: true,
      releaseTag: 'release/v0.0.50',
      platformVersion: '0.0.50',
      verticalProductPackageVersion: '0.3.34+abc123def456',
      standardsVersion: '1.70.82',
      buildDateUtc: '2026-12-02T07:30:00.000Z',
      commitSha: '6d2e62b35abc',
      verticalProductUiArtifactDigest: null,
      verticalProductMembersAllLoaderRef: null,
    })).toEqual({
      release: 'release/v0.0.50',
      verticalProductPackage: '0.3.34+abc123def456',
      appendoStandards: '1.70.82',
      buildDate: '2026-12-02T07:30:00.000Z',
      commit: '6d2e62b35abc',
    });
  });
});
