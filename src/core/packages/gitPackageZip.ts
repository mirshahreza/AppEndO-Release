import AdmZip from 'adm-zip';
import { computePackageArtifactHashFromZip } from './packageArtifactHash';
import { validateManifest } from './PackageManifestValidator';
import {
  buildGitCultureKeys,
  buildGitManifestDraft,
  buildGitNavigationPatch,
  buildGitUiSourceFiles,
  GIT_CULTURE_KEYS_ENTRY,
  GIT_NAV_PATCH_ENTRY,
} from './gitPackagePackRecipe';

export function buildGitPackageZip(): Buffer {
  const zip = new AdmZip();
  zip.addFile(
    GIT_NAV_PATCH_ENTRY,
    Buffer.from(`${JSON.stringify(buildGitNavigationPatch(), null, 2)}\n`, 'utf8'),
  );
  zip.addFile(
    GIT_CULTURE_KEYS_ENTRY,
    Buffer.from(`${JSON.stringify(buildGitCultureKeys(), null, 2)}\n`, 'utf8'),
  );
  for (const file of buildGitUiSourceFiles()) {
    zip.addFile(file.entry, Buffer.from(file.source, 'utf8'));
  }

  const manifest = buildGitManifestDraft();
  const artifactHash = computePackageArtifactHashFromZip(zip);
  const integrity = manifest.integrity as { algorithm: string; artifactHash: string };
  integrity.artifactHash = artifactHash;

  const validated = validateManifest(manifest);
  if (!validated.valid || !validated.manifest) {
    throw new Error(`Git package manifest is invalid: ${validated.errors.join(' ')}`);
  }

  zip.addFile('package.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  return zip.toBuffer();
}