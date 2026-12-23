import AdmZip from 'adm-zip';
import type { PackageManifest } from '../../src/core/packages/PackageManifestValidator';
import { loadPackageApiCatalog } from '../../src/core/packages/packageApiCatalogDescriptions';
import { checkPackageAssistantContent, loadPackageAgentContent } from '../../src/core/packages/packageAgentContent';
import { agentRegistry } from '../../src/core/ai/agents/agentRegistry';
import type { AgentSkillDefinition } from '../../src/shared/api/contracts/ai/agentDefinition';
import type { OperationRegistry } from '../../src/server/services/api-catalog/operationRegistry';

/** Reads a package ZIP into this process only; nothing is installed. Give a package after the ones it depends on. */
export const loadSkillsFromZip = (zipPath: string, registry: OperationRegistry): readonly AgentSkillDefinition[] => {
  const zip = new AdmZip(zipPath);
  const readEntry = (entry: string): string | null => zip.getEntry(entry)?.getData().toString('utf8') ?? null;
  const rawManifest = readEntry('package.json');
  if (!rawManifest) throw new Error(`${zipPath}: no package.json in the ZIP.`);
  const manifest = JSON.parse(rawManifest) as PackageManifest;
  const lookup = (id: string) => registry.get(id);
  const check = checkPackageAssistantContent(manifest.id, manifest, readEntry, lookup);
  if (!check.ok) throw new Error([`${zipPath}: ${check.error}`, ...check.details].join('\n  '));
  const catalog = loadPackageApiCatalog(manifest.id, manifest, readEntry);
  if (catalog?.ok) registry.registerPackage(manifest.id, catalog.operations);
  const content = loadPackageAgentContent(manifest.id, manifest, readEntry, lookup);
  if (!content?.ok) return [];
  agentRegistry.registerPackage({ packageId: manifest.id, agents: content.agents, skills: content.skills, events: content.events });
  return content.skills;
};
