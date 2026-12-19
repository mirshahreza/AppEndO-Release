import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import {
  PACKAGE_API_CATALOG_SCHEMA,
  PACKAGE_API_CATALOG_SCHEMA_VERSION,
  validatePackageApiCatalogDocument,
} from '../packageApiCatalogSidecar';
import { buildPackageZipBuffer, REFERENCE_PACKAGE_SPECS } from '../testkit/packageZipBuilder';

const sampleDoc = (packageId: string) => ({
  schema: PACKAGE_API_CATALOG_SCHEMA,
  schemaVersion: PACKAGE_API_CATALOG_SCHEMA_VERSION,
  catalog: {
    titleKey: `apiCatalog.catalogs.${packageId}.title`,
    sourceKind: 'openapi' as const,
    ownerKind: 'system' as const,
  },
  operations: [
    {
      id: `${packageId}.echo`,
      catalogId: packageId,
      routes: [{ method: 'GET' as const, path: `/api/packages/${packageId}/echo` }],
      summary: 'Echo',
      purpose: 'Smoke test',
      titleKey: `apiCatalog.ops.${packageId}.echo.title`,
      examplesKey: `apiCatalog.ops.${packageId}.echo.examples`,
      input: { type: 'object', properties: {}, additionalProperties: false },
      risk: 'read' as const,
    },
  ],
});

describe('validatePackageApiCatalogDocument', () => {
  it('accepts a minimal valid document', () => {
    const result = validatePackageApiCatalogDocument('demo-pack', sampleDoc('demo-pack'));
    expect(result.valid).toBe(true);
  });

  it('rejects wrong catalogId on operations', () => {
    const doc = sampleDoc('demo-pack');
    doc.operations[0]!.catalogId = 'other';
    const result = validatePackageApiCatalogDocument('demo-pack', doc);
    expect(result.valid).toBe(false);
  });

  it('REFERENCE ref-api-catalog zip ships a valid api_catalog sidecar', () => {
    const spec = REFERENCE_PACKAGE_SPECS.find((row) => row.packageId === 'ref-api-catalog');
    expect(spec).toBeDefined();
    const zip = new AdmZip(buildPackageZipBuffer(spec!));
    const entry = zip.getEntry('api-catalog/operations.json');
    expect(entry).toBeTruthy();
    const parsed = JSON.parse(entry!.getData().toString('utf8'));
    const validation = validatePackageApiCatalogDocument('ref-api-catalog', parsed);
    expect(validation.valid).toBe(true);
    const manifest = JSON.parse(zip.getEntry('package.json')!.getData().toString('utf8'));
    expect(manifest.capabilities.api_catalog).toEqual([{ entry: 'api-catalog/operations.json' }]);
  });
});