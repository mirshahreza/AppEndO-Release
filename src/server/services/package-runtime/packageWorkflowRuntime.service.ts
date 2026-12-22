import { openPackageFiles, type PackageFiles } from './packageFiles.service';
import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import { importWorkflowDefinition } from '../../domain/workflow/portability/workflowDefinitionPortabilityService';
import { findWorkflowDefinitionByScopeAndKey } from '../../domain/workflow/workflowDefinitionRepository';
import { deleteWorkflowDefinition } from '../../domain/workflow/workflowDefinitionDeletionService';
import type { PluginObjectRegistry } from '../../domain/package-domain/types';

type PackageWorkflowInstallResult =
  | { ok: true; installed: Array<{ scopeKey: string; key: string; definitionId: number }> }
  | { ok: false; error: string; details: string[] };

/** Parsed JSON of a package file; undefined when the package has no such file. Throws on invalid JSON. */
function readPackageJsonEntry(files: PackageFiles, entryPath: string): unknown {
  const text = files.readText(entryPath);
  return text == null ? undefined : JSON.parse(text);
}

/**
 * Installs `capabilities.workflows` from a package artifact into the control-plane DB as DRAFT
 * definitions (import never auto-publishes; webhook secrets are never imported).
 */
export async function installPackageWorkflows(
  packageId: string,
  version: string,
  manifest: PackageManifest,
): Promise<PackageWorkflowInstallResult> {
  const workflows = manifest.capabilities.workflows ?? [];
  if (workflows.length === 0) {
    return { ok: true, installed: [] };
  }

  const packageFiles = openPackageFiles(packageId, version);
  if (!packageFiles) {
    return { ok: false, error: `Artifact for package "${packageId}"@${version} was not found.`, details: [] };
  }

  const details: string[] = [];
  const installed: Array<{ scopeKey: string; key: string; definitionId: number }> = [];

  for (const item of workflows) {
    const scopeKey = (item.scopeKey || 'global').trim();
    const key = item.key.trim();
    try {
      const raw = readPackageJsonEntry(packageFiles, item.entry);
      if (raw === undefined) {
        details.push(`Workflow entry "${item.entry}" was not found in the artifact.`);
        continue;
      }
      const existing = await findWorkflowDefinitionByScopeAndKey(scopeKey, key);
      const result = await importWorkflowDefinition(raw, {
        scopeKey,
        key,
        overwrite: existing?.lifecycleStatus === 'DRAFT',
      });
      installed.push({ scopeKey, key, definitionId: result.definition.id });
    } catch (error) {
      details.push(
        `Workflow "${scopeKey}/${key}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (details.length > 0 && installed.length === 0) {
    return { ok: false, error: 'Failed to install package workflows.', details };
  }
  if (details.length > 0) {
    return { ok: false, error: 'Some package workflows failed to install.', details };
  }
  return { ok: true, installed };
}

/** Best-effort uninstall: deletes DRAFT definitions owned by the registry snapshot. ACTIVE defs are left (operator must unpublish). */
export async function uninstallPackageWorkflows(registry: PluginObjectRegistry): Promise<void> {
  for (const record of registry.records.workflows ?? []) {
    const existing = await findWorkflowDefinitionByScopeAndKey(record.scopeKey, record.key);
    if (!existing) continue;
    if (existing.lifecycleStatus !== 'DRAFT') continue;
    try {
      await deleteWorkflowDefinition(existing.id, existing.stateVersion);
    } catch {
      // Best-effort uninstall — leave conflicts for operator.
    }
  }
}
