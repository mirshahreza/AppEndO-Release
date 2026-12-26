import type { ReleaseInfoPayload } from '../../shared/api/contracts/releaseInfo/types';
import type { ReadyReleaseIdentity } from '../../shared/nodeReadiness';
import { ReleaseInfoService } from './releaseInfo/releaseInfo.service';

export function readyReleaseIdentityFromPayload(info: Omit<ReleaseInfoPayload, 'details'>): ReadyReleaseIdentity {
  return {
    release: info.releaseTag,
    verticalProductPackage: info.verticalProductPackageVersion,
    appendoStandards: info.standardsVersion,
    buildDate: info.buildDateUtc,
    commit: info.commitSha,
  };
}

/** Same five fields the About dialog shows. Empty strings if release info cannot be read. */
export function readReadyReleaseIdentity(repoRoot?: string): ReadyReleaseIdentity {
  try {
    const info = new ReleaseInfoService(repoRoot).getReleaseInfo();
    return readyReleaseIdentityFromPayload(info);
  } catch {
    return {
      release: '',
      verticalProductPackage: '',
      appendoStandards: '',
      buildDate: '',
      commit: '',
    };
  }
}
