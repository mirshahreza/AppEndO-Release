export type ReleaseCutPackageEntry = {
  packageId: string;
  /** npm script or phase runner key (optional when zips are produced externally) */
  packCommand?: string;
  /** Full release pipeline (verify + tests); optional for oss-only packages */
  releasePipeline?: string;
  /** Copy zip from this glob relative to repo root after pack */
  zipArtifactGlobs: string[];
};

export const RELEASE_CUT_PACKAGE_REGISTRY: ReleaseCutPackageEntry[] = [
  {
    packageId: 'private-vertical',
    packCommand: 'private-vertical:pack',
    releasePipeline: 'private-vertical:release',
    zipArtifactGlobs: ['runtime/package-artifacts/private-vertical/private-vertical-*.zip'],
  },
];


export function registryEntryFor(packageId: string): ReleaseCutPackageEntry | undefined {
  return RELEASE_CUT_PACKAGE_REGISTRY.find((e) => e.packageId === packageId);
}
