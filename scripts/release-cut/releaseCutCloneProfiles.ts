/**
 * Clone-line profiles for release-cut exports (OSS + per-package private deploy repos).
 * Add a profile when a new package gets its own AppEndO-<Package> git line.
 */
import path from 'node:path';

export type ReleaseCutCloneProfileId = 'oss' | 'private-vertical';

export type ReleaseCutCloneProfile = {
  id: ReleaseCutCloneProfileId;
  /** Human label for README / CLONE_PROFILE */
  title: string;
  /** Default SQL Server control-plane database name — isolate from monorepo `AppEnd` */
  recommendedControlPlaneDatabase: string;
  /** Dev server port when running beside the main monorepo */
  recommendedDevPort: number;
  /** Template under scripts/release-cut/templates/ */
  settingsRecommendedTemplate: string;
  cloneProfileDocTemplate: string;
  /** Extra path segments excluded from source snapshot (in addition to oss vertical scrub) */
  sourcePathExcludeSegments?: string[];
};

export const RELEASE_CUT_CLONE_PROFILES: Record<ReleaseCutCloneProfileId, ReleaseCutCloneProfile> = {
  oss: {
    id: 'oss',
    title: 'AppEndO source-available public snapshot (AppEndO-Release)',
    recommendedControlPlaneDatabase: 'AppEndORelease',
    recommendedDevPort: 3100,
    settingsRecommendedTemplate: 'settings.recommended.oss.json',
    cloneProfileDocTemplate: 'CLONE_PROFILE.oss.md',
  },
  'private-vertical': {
    id: 'private-vertical',
    title: 'AppEndO private-vertical private deploy (AppEndO-private-vertical)',
    recommendedControlPlaneDatabase: 'AppEndOrivateVertical',
    recommendedDevPort: 3200,
    settingsRecommendedTemplate: 'settings.recommended.private-vertical.json',
    cloneProfileDocTemplate: 'CLONE_PROFILE.private-vertical.md',
    sourcePathExcludeSegments: [
      `${path.sep}packages-storage${path.sep}runtimes${path.sep}`,
      `${path.sep}packages-storage${path.sep}artifacts${path.sep}`,
      `${path.sep}runtime${path.sep}package-artifacts${path.sep}`,
    ],
  },
};

export function cloneProfileFor(id: ReleaseCutCloneProfileId): ReleaseCutCloneProfile {
  const profile = RELEASE_CUT_CLONE_PROFILES[id];
  if (!profile) {
    throw new Error(`Unknown release-cut clone profile: ${id}`);
  }
  return profile;
}
