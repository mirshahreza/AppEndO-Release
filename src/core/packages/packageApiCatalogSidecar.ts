import {
  OPERATION_HTTP_METHODS,
  OPERATION_RISKS,
  OPERATION_TAGS,
  type OperationDescription,
  type OperationHttpMethod,
  type OperationRisk,
  type OperationTag,
} from '../../shared/api/contracts/api-catalog/types';

export const PACKAGE_API_CATALOG_SCHEMA = 'appendo-package-api-catalog';
export const PACKAGE_API_CATALOG_SCHEMA_VERSION = '1.0.0';

export type PackageApiCatalogManifestEntry = {
  entry: string;
};

export type PackageApiCatalogDocument = {
  schema: typeof PACKAGE_API_CATALOG_SCHEMA;
  schemaVersion: typeof PACKAGE_API_CATALOG_SCHEMA_VERSION;
  catalog: {
    titleKey: string;
    sourceKind: 'openapi' | 'mcp';
    ownerKind?: 'system' | 'org' | 'personal';
    slug?: string;
  };
  operations: OperationDescription[];
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const isHttpMethod = (value: unknown): value is OperationHttpMethod => (
  typeof value === 'string' && (OPERATION_HTTP_METHODS as readonly string[]).includes(value)
);

const isRisk = (value: unknown): value is OperationRisk => (
  typeof value === 'string' && (OPERATION_RISKS as readonly string[]).includes(value)
);

const isTag = (value: unknown): value is OperationTag => (
  typeof value === 'string' && (OPERATION_TAGS as readonly string[]).includes(value)
);

export function validatePackageApiCatalogDocument(
  packageId: string,
  raw: unknown,
): { valid: true; document: PackageApiCatalogDocument } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(raw)) {
    return { valid: false, errors: ['Root must be an object.'] };
  }
  if (raw.schema !== PACKAGE_API_CATALOG_SCHEMA) {
    errors.push(`schema must be "${PACKAGE_API_CATALOG_SCHEMA}".`);
  }
  if (raw.schemaVersion !== PACKAGE_API_CATALOG_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be "${PACKAGE_API_CATALOG_SCHEMA_VERSION}".`);
  }
  if (!isRecord(raw.catalog)) {
    errors.push('catalog must be an object.');
  } else {
    if (typeof raw.catalog.titleKey !== 'string' || !raw.catalog.titleKey.trim()) {
      errors.push('catalog.titleKey is required.');
    }
    if (raw.catalog.sourceKind !== 'openapi' && raw.catalog.sourceKind !== 'mcp') {
      errors.push('catalog.sourceKind must be openapi or mcp.');
    }
  }
  if (!Array.isArray(raw.operations) || raw.operations.length === 0) {
    errors.push('operations must be a non-empty array.');
  }

  if (Array.isArray(raw.operations)) {
    raw.operations.forEach((item, index) => {
      if (!isRecord(item)) {
        errors.push(`operations[${index}] must be an object.`);
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        errors.push(`operations[${index}].id is required.`);
      }
      if (item.catalogId !== packageId) {
        errors.push(`operations[${index}].catalogId must be "${packageId}".`);
      }
      if (!Array.isArray(item.routes) || item.routes.length === 0) {
        errors.push(`operations[${index}].routes must be a non-empty array.`);
      } else {
        item.routes.forEach((route, routeIndex) => {
          if (!isRecord(route) || !isHttpMethod(route.method) || typeof route.path !== 'string' || !route.path.startsWith('/')) {
            errors.push(`operations[${index}].routes[${routeIndex}] must have method and path.`);
          }
        });
      }
      if (typeof item.summary !== 'string' || !item.summary.trim()) {
        errors.push(`operations[${index}].summary is required.`);
      }
      if (typeof item.purpose !== 'string' || !item.purpose.trim()) {
        errors.push(`operations[${index}].purpose is required.`);
      }
      if (typeof item.titleKey !== 'string' || !item.titleKey.trim()) {
        errors.push(`operations[${index}].titleKey is required.`);
      }
      if (typeof item.examplesKey !== 'string' || !item.examplesKey.trim()) {
        errors.push(`operations[${index}].examplesKey is required.`);
      }
      if (
        !isRecord(item.input) || item.input.type !== 'object' || item.input.additionalProperties !== false
        || !isRecord(item.input.properties)
      ) {
        errors.push(`operations[${index}].input must be an object schema with properties and additionalProperties: false.`);
      }
      if (!isRisk(item.risk)) {
        errors.push(`operations[${index}].risk is invalid.`);
      }
      if (item.tags !== undefined) {
        if (!Array.isArray(item.tags) || item.tags.some((tag) => !isTag(tag))) {
          errors.push(`operations[${index}].tags must be valid operation tags.`);
        }
      }
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    document: raw as unknown as PackageApiCatalogDocument,
  };
}