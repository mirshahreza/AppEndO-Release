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
      summary: 'Echo',
      purpose: 'Demo',
      titleKey: `apiCatalog.ops.${packageId}.echo.title`,
      examplesKey: `apiCatalog.ops.${packageId}.echo.examples`,
      input: { type: 'object', properties: {}, additionalProperties: false },
      risk: 'read',
    },
  ],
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

    // The catalog is read from the uploaded artifact ZIP, like culture keys.
    const artifactDir = path.join(tempRoot, 'artifacts', packageId);
    fs.mkdirSync(artifactDir, { recursive: true });
    const zip = new AdmZip();
    zip.addFile('api-catalog/operations.json', Buffer.from(JSON.stringify(catalogJson), 'utf8'));
    zip.writeZip(path.join(artifactDir, `${version}.zip`));

    const { resetApiCatalogModelsForTests, ensureApiCatalogTables } = await import(
      '../../../domain/api-catalog/apiCatalogSequelizeModels',
    );
    resetApiCatalogModelsForTests();
    holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    await ensureApiCatalogTables(holder.sequelize);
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

    await removePackageApiCatalog(packageId);
    const after = await apiCatalogRepository.listCatalogs();
    expect(after.some((row) => row.id === packageId)).toBe(false);
    expect(operationRegistry.get(`${packageId}.echo`)).toBeUndefined();
  });
});