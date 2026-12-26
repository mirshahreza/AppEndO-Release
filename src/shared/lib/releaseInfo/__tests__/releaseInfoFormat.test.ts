import { describe, expect, it } from 'vitest';
import {
  formatBuildDateDisplay,
  formatReleaseInfoClipboardText,
  shortCommitSha,
} from '../releaseInfoFormat';
import type { ReleaseInfoPayload } from '../../../api/contracts/releaseInfo/types';

const sample: ReleaseInfoPayload = {
  success: true,
  releaseTag: 'release/v0.0.26',
  platformVersion: '0.0.26',
  verticalProductPackageVersion: '0.3.31',
  standardsVersion: '1.70.82',
  buildDateUtc: '2026-11-24T06:00:00.000Z',
  commitSha: 'abcdef1234567890',
  details: { runningPlatformVersion: '0.0.58', packages: [{ id: 'sample-shop', name: 'Sample shop', version: '1.2.3' }] },
};

describe('releaseInfoFormat', () => {
  it('shortens commit sha to eight characters', () => {
    expect(shortCommitSha(sample.commitSha)).toBe('abcdef12');
  });

  it('formats multi-line clipboard text', () => {
    const text = formatReleaseInfoClipboardText(sample);
    expect(text).toContain('Platform: v0.0.58\nSample shop: v1.2.3');
    expect(text).not.toContain('0.0.26');
    expect(text).toContain('Commit: abcdef12');
  });

  it('formats build date for display', () => {
    expect(formatBuildDateDisplay('2026-11-24T06:00:00.000Z')).toBe('2026-11-24 06:00:00 UTC');
  });

  it('leaves the platform brand and the commit out for an installed product', () => {
    const text = formatReleaseInfoClipboardText(sample, { verticalProductContext: true });
    expect(text).toContain('\nStandards: v1.70.82');
    expect(text).not.toMatch(/AppEndO|Commit/);
  });
});
