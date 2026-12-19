/** Query keys only — keep this module free of the server-functions catalog chunk. */
export const serverFunctionsQueryKeys = {
  all: ['server-functions'] as const,
  catalog: () => [...serverFunctionsQueryKeys.all, 'catalog'] as const,
  unusedCatalog: () => [...serverFunctionsQueryKeys.all, 'unused-catalog'] as const,
  draft: (id: string) => [...serverFunctionsQueryKeys.all, 'draft', id] as const,
};
