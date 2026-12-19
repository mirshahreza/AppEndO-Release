import { rolesHaveFunctionAccessBypass } from '../../../lib/server-functions/functionAccessBypass';

/**
 * #31 decision 14 — regular users get data only through user-scoped layers (operations, Data API,
 * PivotSpec). These assistant tools run caller-written SQL, read a data source's schema straight
 * from the database, or run a Data API outside its Function Access Control: ADMIN and DEVELOPER only.
 */
export const RAW_DATA_TOOL_NAMES: readonly string[] = [
  'list_data_sources',
  'describe_schema',
  'query_readonly',
  'data_api_try',
];

const RAW_DATA_TOOL_NAME_SET = new Set(RAW_DATA_TOOL_NAMES);

export const isRawDataToolName = (name: string): boolean => RAW_DATA_TOOL_NAME_SET.has(name);

export type RawDataPrincipal = {
  isAdmin?: boolean;
  roles?: readonly string[];
};

/** ADMIN or DEVELOPER (the same role pair that bypasses Function Access Control and row scope). */
export const principalMayUseRawData = (principal: RawDataPrincipal | null | undefined): boolean => {
  if (!principal) return false;
  if (principal.isAdmin === true) return true;
  return rolesHaveFunctionAccessBypass((principal.roles ?? []).map((role) => String(role).toUpperCase()));
};

export const RAW_DATA_TOOL_REFUSAL = 'This tool reads the database directly and is for admins and developers only. Use find_operations / run_operation, a Data API or a dashboard pivot instead.';
