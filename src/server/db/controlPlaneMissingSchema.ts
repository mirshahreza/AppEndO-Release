import { getControlPlaneSequelize } from './controlPlaneSequelize';

/**
 * #327 — tells a schema that is not upgraded yet from every other database error. Only the first may be
 * read as "nobody uses this yet"; the second must stay an error, so a check never passes by accident.
 */
export const isControlPlaneSchemaMissing = async (table: string, column?: string): Promise<boolean> => {
  const queryInterface = getControlPlaneSequelize().getQueryInterface();
  if (!(await queryInterface.tableExists(table))) return true;
  if (!column) return false;
  return !(column in await queryInterface.describeTable(table));
};
