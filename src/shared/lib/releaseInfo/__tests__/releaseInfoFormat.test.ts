import { describe, expect, it } from 'vitest';
import {
  formatBuildDateDisplay,
  formatReleaseInfoClipboardText,
  resolveDisplayedReleaseTag,
  shortCommitSha,
} from '../releaseInfoFormat';
// appendo-package:private-vertical:start
import { verticalProductPackageReleaseTag } from '../releaseInfoFormat';
// appendo-package:private-vertical:end
import type { ReleaseInfoPayload } from '../../../api/contracts/releaseInfo/types';

const sample: ReleaseInfoPayload = {
  success: true,
  releaseTag: 'release/v0.0.26',
  platformVersion: '0.0.26',
  verticalProductPackageVersion: '0.3.31',
  standardsVersion: '1.70.82',
  buildDateUtc: '2026-11-24T06:00:00.000Z',
  commitSha: 'abcdef1234567890',
};

describe('releaseInfoFormat', () => {
  it('shortens commit sha to eight characters', () => {
    expect(shortCommitSha(sample.commitSha)).toBe('abcdef12');
  });

  it('formats multi-line clipboard text', () => {
    const text = formatReleaseInfoClipboardText(sample);
    expect(text).toContain('Release: release/v0.0.26');
    expect(text).toContain('Commit: abcdef12');
  });

  it('formats build date for display', () => {
    expect(formatBuildDateDisplay('2026-11-24T06:00:00.000Z')).toBe('2026-11-24 06:00:00 UTC');
  });

  // appendo-package:private-vertical:start
  it('uses private-vertical platform release tag in private-vertical About context', () => {
    expect(verticalProductPackageReleaseTag('0.3.31')).toBe('private-vertical/v0.3.31');
    expect(resolveDisplayedReleaseTag(sample, true)).toBe('private-vertical/v0.0.26');
    expect(resolveDisplayedReleaseTag(sample, false)).toBe('release/v0.0.26');
    const text = formatReleaseInfoClipboardText(sample, { verticalProductContext: true });
    expect(text).toContain('Release: private-vertical/v0.0.26');
    expect(text).toContain('\nStandards: v1.70.82');
    expect(text).not.toMatch(/AppEndO|Commit/);
  });
  // appendo-package:private-vertical:end
});