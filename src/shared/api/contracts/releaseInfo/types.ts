export type InstalledPackageInfo = { id: string; name: string; version: string };

/** Only an ADMIN or DEVELOPER session gets this. */
export type ReleaseInfoDetails = {
  /**
   * Version of the AppEndO platform that runs. Not `platformVersion`: a product deploy may write its own
   * install number there. Null when it is not known.
   */
  runningPlatformVersion: string | null;
  packages: InstalledPackageInfo[];
};

export type ReleaseInfoPayload = {
  success: true;
  releaseTag: string;
  platformVersion: string;
  verticalProductPackageVersion: string;
  standardsVersion: string;
  buildDateUtc: string;
  commitSha: string;
  /** Fingerprint of private-vertical designer publish + portal registry (compare local vs prod; excludes ETL data). */
  verticalProductUiArtifactDigest: string | null;
  verticalProductMembersAllLoaderRef: string | null;
  details?: ReleaseInfoDetails;
};

export type ChangelogSection = {
  version: string;
  date: string;
  bodyMarkdown: string;
};

export type ReleaseChangelogPayload = {
  success: true;
  sections: ChangelogSection[];
};