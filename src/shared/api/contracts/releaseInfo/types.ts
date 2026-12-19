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