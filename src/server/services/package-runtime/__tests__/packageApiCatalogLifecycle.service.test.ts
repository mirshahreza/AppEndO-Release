import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import AdmZip from 'adm-zip';
import {
  PACKAGE_API_CATALOG_SCHEMA,
  PACKAGE_API_CATALOG_SCHEMA_VERSION,
} from '../../../../core/packages/packageApiCatalogSidecar';
import type { PackageManifest } from '../../../../core/packages/PackageManifestValidator';

const packageId = 'api-catalog-demo';
const version = '1.0.0';

let tempRoot = '';
let previousStorageRoot: string | undefined;
const holder: { sequelize: Sequelize | null } = { sequelize: null };

const manifest: PackageManifest = {
  $schemaVersion: '1.0',
  id: packageId,
  name: 'API catalog demo',
  version,
  requiredAppVersion: '>=1.0.0',
  dependencies: [],
  capabilities: {
    apis: [],
    ui_components: [],
    db_objects: [],
    mcp_servers: [],
    install_hooks: [],
    edge_models: [],
    edge_apis: [],
    edge_model_studio_meta: [],
    api_catalog: [{ entry: 'api-catalog/operations.json' }],
    culture_keys: [
      { entry: 'culture/us.json' },
      { entry: 'culture/ir.json', bundleId: 'ir' },
      { entry: 'culture/iq.json', bundleId: 'iq' },
    ],
  },
  overridePolicy: {
    apis: 'deny',
    ui_components: 'deny',
    db_objects: 'deny',
    mcp_servers: 'deny',
  },
  integrity: { algorithm: 'sha256', artifactHash: '0'.repeat(64) },
};

const catalogJson = {
  schema: PACKAGE_API_CATALOG_SCHEMA,
  schemaVersion: PACKAGE_API_CATALOG_SCHEMA_VERSION,
  catalog: {
    titleKey: 'apiCatalog.catalogs.api-catalog-demo.title',
    sourceKind: 'openapi',
  },
  operations: [
    {
      id: `${packageId}.echo`,
      catalogId: packageId,
      routes: [{ method: 'GET', path: `/api/packages/${packageId}/echo` }],
      summary: 'Echoes the package name.',
      purpose: 'Use to check that the demo package answers.',
      titleKey: `apiCatalog.ops.${packageId}.echo.title`,
      examplesKey: `apiCatalog.ops.${packageId}.echo.examples`,
      input: { type: 'object', properties: {}, additionalProperties: false },
      output: { fields: [{ name: 'name', description: 'Name of the package.' }] },
      risk: 'read',
    },
  ],
};

const titleKey = `apiCatalog.ops.${packageId}.echo.title`;
const examplesKey = `apiCatalog.ops.${packageId}.echo.examples`;
const cultureFiles: Record<string, Record<string, string>> = {
  'culture/us.json': { [titleKey]: 'Echo the demo', [examplesKey]: 'Echo the demo\nIs the demo there' },
  'culture/ir.json': { [titleKey]: 'پژواک نمونه', [examplesKey]: 'نمونه را پژواک کن\nنمونه هست؟' },
  'culture/iq.json': { [titleKey]: 'صدى العرض', [examplesKey]: 'ردد العرض\nهل العرض موجود' },
};

const writeArtifact = (files: Record<string, unknown>) => {
  const artifactDir = path.join(tempRoot, 'artifacts', packageId);
  fs.mkdirSync(artifactDir, { recursive: true });
  const zip = new AdmZip();
  for (const [entry, content] of Object.entries(files)) {
    zip.addFile(entry, Buffer.from(JSON.stringify(content), 'utf8'));
  }
  zip.writeZip(path.join(artifactDir, `${version}.zip`));
};

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => {
    if (!holder.sequelize) throw new Error('test sequelize not ready');
    return holder.sequelize;
  },
  controlPlaneSequelizeSyncOptions: () => ({}),
}));

describe('packageApiCatalogLifecycle.service', () => {
  beforeEach(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-api-catalog-'));
    previousStorageRoot = process.env.PACKAGE_STORAGE_ROOT;
    process.env.PACKAGE_STORAGE_ROOT = tempRoot;

    // The catalog and its texts are read from the uploaded artifact ZIP.
    writeArtifact({ 'api-catalog/operations.json': catalogJson, ...cultureFiles });

    const { resetApiCatalogModelsForTests, ensureApiCatalogTables } = await import(
      '../../../domain/api-catalog/apiCatalogSequelizeModels',
    );
    resetApiCatalogModelsForTests();
    holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    await ensureApiCatalogTables(holder.sequelize);
    const { getAgentOverrideModel } = await import('../../../domain/ai/agentOverrideSequelizeModels');
    await getAgentOverrideModel(holder.sequelize).sync();
  });

  afterEach(async () => {
    process.env.PACKAGE_STORAGE_ROOT = previousStorageRoot;
    await holder.sequelize?.close();
    holder.sequelize = null;
    const { resetApiCatalogModelsForTests } = await import('../../../domain/api-catalog/apiCatalogSequelizeModels');
    resetApiCatalogModelsForTests();
    fs.rmSync(tempRoot, { recursive: true, force: true });
    const { operationRegistry } = await import('../../api-catalog/operationRegistry');
    operationRegistry.clearForTests();
  });

  it('sync on install registers catalog row and operations', async () => {
    const { syncPackageApiCatalogFromInstall, removePackageApiCatalog } = await import(
      '../packageApiCatalogLifecycle.service',
    );
    const { apiCatalogRepository } = await import('../../../domain/api-catalog/apiCatalogRepository');
    const { operationRegistry } = await import('../../api-catalog/operationRegistry');

    const result = await syncPackageApiCatalogFromInstall(packageId, version, manifest);
    expect(result).toEqual({ ok: true });

    const catalogs = await apiCatalogRepository.listCatalogs();
    expect(catalogs.some((row) => row.id === packageId && row.packageId === packageId)).toBe(true);
    expect(operationRegistry.get(`${packageId}.echo`)?.catalogId).toBe(packageId);
    // The registered operation carries the texts the package ships.
    const { operationTitle, operationExamples } = await import('../../api-catalog/operationText');
    const registered = operationRegistry.get(`${packageId}.echo`)!;
    expect(operationTitle(registered, 'ir')).toBe('پژواک نمونه');
    expect(operationExamples(registered, 'iq')).toBe('ردد العرض\nهل العرض موجود');

    await removePackageApiCatalog(packageId);
    const after = await apiCatalogRepository.listCatalogs();
    expect(after.some((row) => row.id === packageId)).toBe(false);
    expect(operationRegistry.get(`${packageId}.echo`)).toBeUndefined();
  });

  it('#242 — registers the skills of the package, replaces them on upgrade and removes them with it', async () => {
    const { syncPackageApiCatalogFromInstall, removePackageApiCatalog, checkPackageApiCatalogBeforeInstall } = await import('../packageApiCatalogLifecycle.service');
    const { agentRegistry } = await import('../../../../core/ai/agents/agentRegistry');
    const operationId = `${packageId}.echo`;
    const skill = {
      id: `${packageId}.checks.echo`,
      version: 1,
      titleKey,
      examplesKey,
      summary: 'Checks the demo.',
      purpose: 'Use when the user wants to know that the demo works.',
      input: { type: 'object', properties: {}, additionalProperties: false },
      instructions: 'Run the echo and say what came back.',
      operations: [operationId],
      runModes: ['chat'],
      result: 'message',
      tests: ['نمونه را بررسی کن', 'Check the demo', 'Is the demo fine'].map((prompt) => ({ prompt, expectOperations: [operationId] })),
    };
    const withSkills: PackageManifest = { ...manifest, capabilities: { ...manifest.capabilities, agent_skills: [{ entry: 'agents/skills.json' }] } };
    const write = (over: Record<string, unknown>) => writeArtifact({
      'api-catalog/operations.json': catalogJson,
      ...cultureFiles,
      'agents/skills.json': { schema: 'appendo-package-agent-skills', schemaVersion: '1.0.0', skills: [{ ...skill, ...over }] },
    });

    write({});
    expect(await syncPackageApiCatalogFromInstall(packageId, version, withSkills)).toEqual({ ok: true });
    expect(agentRegistry.getSkill(skill.id)).toMatchObject({ version: 1, packageId });
    write({ version: 2 });
    await syncPackageApiCatalogFromInstall(packageId, version, withSkills);
    expect(agentRegistry.listSkills().map((item) => item.version)).toEqual([2]);
    write({ tests: [] });
    expect(checkPackageApiCatalogBeforeInstall(packageId, version, withSkills)).toMatchObject({ ok: false });
    const { getAgentOverrideModel } = await import('../../../domain/ai/agentOverrideSequelizeModels');
    const overrides = getAgentOverrideModel(holder.sequelize!);
    await overrides.create({ targetKind: 'skill', targetKey: skill.id, enabled: false });
    await removePackageApiCatalog(packageId);
    expect(agentRegistry.listSkills({ includeDisabled: true })).toEqual([]);
    expect(await overrides.count()).toBe(0);
  });

  it('refuses an under-described package at install and registers nothing', async () => {
    const { syncPackageApiCatalogFromInstall, checkPackageApiCatalogBeforeInstall } = await import(
      '../packageApiCatalogLifecycle.service',
    );
    const { apiCatalogRepository } = await import('../../../domain/api-catalog/apiCatalogRepository');
    const { operationRegistry } = await import('../../api-catalog/operationRegistry');
    const underDescribed = {
      ...catalogJson,
      operations: [{
        ...catalogJson.operations[0],
        input: {
          type: 'object',
          properties: { text: { type: 'string' } },
          additionalProperties: false,
        },
        output: undefined,
      }],
    };
    const { 'culture/ir.json': _persian, ...withoutPersian } = cultureFiles;
    writeArtifact({ 'api-catalog/operations.json': underDescribed, ...withoutPersian });

    const check = checkPackageApiCatalogBeforeInstall(packageId, version, manifest);
    expect(check.ok).toBe(false);
    if (check.ok) return;
    expect(check.details).toEqual([
      `${packageId}.echo: input "text" has no description`,
      `${packageId}.echo: title missing in fa`,
      `${packageId}.echo: examples missing in fa`,
      `${packageId}.echo: fewer than two Persian examples`,
      `${packageId}.echo: read operation describes no output fields`,
    ]);

    const result = await syncPackageApiCatalogFromInstall(packageId, version, manifest);
    expect(result).toMatchObject({ ok: false, details: check.details });
    expect((await apiCatalogRepository.listCatalogs()).some((row) => row.id === packageId)).toBe(false);
    expect(operationRegistry.get(`${packageId}.echo`)).toBeUndefined();
  });

  it('passes a package that ships no api_catalog', async () => {
    const { checkPackageApiCatalogBeforeInstall } = await import('../packageApiCatalogLifecycle.service');
    const withoutCatalog: PackageManifest = {
      ...manifest,
      capabilities: { ...manifest.capabilities, api_catalog: undefined },
    };
    expect(checkPackageApiCatalogBeforeInstall(packageId, version, withoutCatalog)).toEqual({ ok: true });
  });
});
