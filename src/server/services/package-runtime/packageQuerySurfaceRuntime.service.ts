import { openPackageFiles, type PackageFiles } from './packageFiles.service';
import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import { normalizeQuerySurfaceBindingDocument } from '../../../shared/api/contracts/data-api';
import { deleteQuerySurfaceBinding, saveQuerySurfaceBinding } from '../query-surface/querySurfaceBindingStore';

type PackageQuerySurfaceInstallResult =
  | { ok: true; installed: { bindings: string[] } }
  | { ok: false; error: string; details: string[]; installed: { bindings: string[] } };

/** Parsed JSON of a package file; undefined when the package has no such file. Throws on invalid JSON. */
function readPackageJsonEntry(files: PackageFiles, entryPath: string): unknown {
  const text = files.readText(entryPath);
  return text == null ? undefined : JSON.parse(text);
}

export async function installPackageQuerySurfaceData(
  packageId: string,
  version: string,
  manifest: PackageManifest,
): Promise<PackageQuerySurfaceInstallResult> {
  const bindings = manifest.capabilities.query_surface_bindings ?? [];
  if (bindings.length === 0) {
    return { ok: true, installed: { bindings: [] } };
  }

  const packageFiles = openPackageFiles(packageId, version);
  if (!packageFiles) {
    return {
      ok: false,
      error: `Artifact for package "${packageId}"@${version} was not found.`,
      details: [],
      installed: { bindings: [] },
    };
  }

  const details: string[] = [];
  const installedBindings: string[] = [];

  for (const item of bindings) {
    const raw = readPackageJsonEntry(packageFiles, item.entry);
    if (raw === undefined) {
      details.push(`Query surface binding entry "${item.entry}" is missing from artifact.`);
      continue;
    }
    const normalized = normalizeQuerySurfaceBindingDocument(raw);
    if (!normalized.ok) {
      details.push(`Query surface binding "${item.edgeModelId}" failed: ${normalized.message}`);
      continue;
    }
    try {
      saveQuerySurfaceBinding(normalized.binding);
      installedBindings.push(normalized.binding.edgeModelId);
    } catch (error: unknown) {
      details.push(`Query surface binding "${item.edgeModelId}" failed: ${error instanceof Error ? error.message : 'save error'}`);
    }
  }

  if (details.length > 0) {
    return {
      ok: false,
      error: 'One or more query surface bindings failed to install.',
      details,
      installed: { bindings: installedBindings },
    };
  }

  return { ok: true, installed: { bindings: installedBindings } };
}

export function uninstallPackageQuerySurfaceData(installed: { bindings: string[] }): void {
  for (const edgeModelId of installed.bindings) {
    deleteQuerySurfaceBinding(edgeModelId);
  }
}
