import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import {
  checkPackageApiCatalogDescriptions,
  loadPackageApiCatalog,
} from '../../../../core/packages/packageApiCatalogDescriptions';
import { buildPackageZipBuffer, REFERENCE_PACKAGE_SPECS } from '../../../../core/packages/testkit/packageZipBuilder';
import referenceOperationTexts from '../../../../core/packages/testkit/test-support/referenceOperationTexts.json';
import type { PackageManifest } from '../../../../core/packages/PackageManifestValidator';
import { operationExamples, operationTitle, operationTitleTexts } from '../operationText';

/** #31 Phase 2 (decision 13) — package operations meet the description bar with the texts they ship. */

const readZip = (buffer: Buffer) => {
  const zip = new AdmZip(buffer);
  const manifest = JSON.parse(zip.readAsText('package.json')) as PackageManifest;
  const files = new Map(zip.getEntries().map((entry) => [entry.entryName, entry.getData().toString('utf8')]));
  return { manifest, files };
};

const referenceSpec = REFERENCE_PACKAGE_SPECS.find((spec) => spec.packageId === 'ref-api-catalog')!;

describe('package description bar', () => {
  it('the testkit reference package meets the bar and its operation carries its own texts', () => {
    const { manifest, files } = readZip(buildPackageZipBuffer(referenceSpec));
    const read = (entry: string) => files.get(entry) ?? null;
    expect(checkPackageApiCatalogDescriptions('ref-api-catalog', manifest, read)).toEqual({ ok: true });

    const loaded = loadPackageApiCatalog('ref-api-catalog', manifest, read);
    expect(loaded?.ok).toBe(true);
    if (!loaded?.ok) return;
    const [operation] = loaded.operations;
    expect(operationTitle(operation!, 'ir')).toBe(referenceOperationTexts.ir.title);
    expect(operationExamples(operation!, 'iq')).toBe(referenceOperationTexts.iq.examples);
    expect(operationTitleTexts(operation!)).toEqual({
      us: referenceOperationTexts.us.title,
      ir: referenceOperationTexts.ir.title,
      iq: referenceOperationTexts.iq.title,
    });
  });

  it('lists operationId: problem for an under-described package', () => {
    const { manifest, files } = readZip(buildPackageZipBuffer(referenceSpec));
    const catalog = JSON.parse(files.get('api-catalog/operations.json')!) as {
      operations: Array<Record<string, unknown>>;
    };
    catalog.operations[0] = { ...catalog.operations[0], summary: 'Checks it. Then reports.', output: undefined };
    files.set('api-catalog/operations.json', JSON.stringify(catalog));
    files.delete('culture/iq.json');

    const result = checkPackageApiCatalogDescriptions('ref-api-catalog', manifest, (entry) => files.get(entry) ?? null);
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining('without a full chat description'),
      details: [
        'ref-api-catalog.health: summary is more than one sentence',
        'ref-api-catalog.health: title missing in ar',
        'ref-api-catalog.health: examples missing in ar',
        'ref-api-catalog.health: read operation describes no output fields',
      ],
    });
  });

  it('passes a package without api_catalog', () => {
    const { manifest } = readZip(buildPackageZipBuffer(REFERENCE_PACKAGE_SPECS[0]!));
    expect(checkPackageApiCatalogDescriptions('ref-hello-widget', manifest, () => null)).toEqual({ ok: true });
  });

  it('the package builder refuses to build an under-described package', () => {
    expect(() => buildPackageZipBuffer(referenceSpec, { omitEntries: ['culture/ir.json'] }))
      .toThrow(/ref-api-catalog\.health: fewer than two Persian examples/);
  });
});
