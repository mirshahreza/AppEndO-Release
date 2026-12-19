/** Query keys only — keep this module free of schema/zod so auth can invalidate without the Data Sources chunk. */
export const dataSourcesQueryKeys = {
  all: ['data-sources'] as const,
  list: () => [...dataSourcesQueryKeys.all, 'list'] as const,
  schemaObjects: (dataSourceId: string, objectType: string) => (
    [...dataSourcesQueryKeys.all, 'schema-objects', dataSourceId, objectType] as const
  ),
  objectFields: (dataSourceId: string, objectType: string, objectName: string) => (
    [...dataSourcesQueryKeys.all, 'object-fields', dataSourceId, objectType, objectName] as const
  ),
  objectRelations: (dataSourceId: string, objectType: string, objectName: string) => (
    [...dataSourcesQueryKeys.all, 'object-relations', dataSourceId, objectType, objectName] as const
  ),
  deletePreview: (
    dataSourceId: string,
    objectType: string,
    objectName: string,
    functionKind?: string,
  ) => (
    [...dataSourcesQueryKeys.all, 'delete-preview', dataSourceId, objectType, objectName, functionKind ?? 'all'] as const
  ),
  objectDefinition: (
    dataSourceId: string,
    objectType: string,
    objectName: string,
    functionKind?: string,
  ) => (
    [...dataSourcesQueryKeys.all, 'object-definition', dataSourceId, objectType, objectName, functionKind ?? 'all'] as const
  ),
  objectDependencies: (
    dataSourceId: string,
    objectType: string,
    objectName: string,
    functionKind?: string,
  ) => (
    [...dataSourcesQueryKeys.all, 'object-dependencies', dataSourceId, objectType, objectName, functionKind ?? 'all'] as const
  ),
};
