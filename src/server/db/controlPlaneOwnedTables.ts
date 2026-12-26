import { DataTypes, literal, Op, type ModelAttributeColumnOptions, type ModelStatic, type Model, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from './controlPlaneSequelize';
import { CONTROL_PLANE_TABLE_MODELS } from './controlPlaneTableModels';
import {
  CONTROL_PLANE_TABLE_CONSTRAINTS,
  type ControlPlaneForeignKey,
  type ControlPlaneIndex,
} from './controlPlaneTableConstraints';
import { logger } from '../../core/logging/Logger';

const tableNameOf = (model: ModelStatic<Model>): string => {
  const name = model.getTableName();
  return typeof name === 'string' ? name : name.tableName;
};

const indexFields = (index: ControlPlaneIndex) =>
  index.columns.map((column) => {
    const [name, order] = column.split(' ');
    return order === 'DESC' ? { name, order: 'DESC' as const } : name;
  });

/**
 * The model's columns as `createTable` takes them. A `DataTypes.NOW` default becomes a database
 * default, so raw inserts that leave the column out still get a timestamp. On SQLite the foreign
 * keys go into `CREATE TABLE` itself: SQLite cannot add one to an existing table.
 */
const createTableAttributes = (
  model: ModelStatic<Model>,
  foreignKeys: readonly ControlPlaneForeignKey[],
  inlineForeignKeys: boolean,
): Record<string, ModelAttributeColumnOptions> => {
  const attributes: Record<string, ModelAttributeColumnOptions> = {};
  for (const [key, attribute] of Object.entries(model.getAttributes())) {
    const column = (attribute.field ?? key) as string;
    const next: ModelAttributeColumnOptions = { ...attribute };
    if (attribute.defaultValue instanceof DataTypes.NOW) {
      next.defaultValue = literal('CURRENT_TIMESTAMP');
    }
    const foreignKey = inlineForeignKeys ? foreignKeys.find((fk) => fk.columns[0] === column) : undefined;
    if (foreignKey) {
      next.references = { model: foreignKey.table, key: foreignKey.referencedColumns[0] };
      next.onDelete = foreignKey.onDelete;
      next.onUpdate = foreignKey.onUpdate;
    }
    attributes[key] = next;
  }
  return attributes;
};

const addForeignKey = async (sequelize: Sequelize, table: string, foreignKey: ControlPlaneForeignKey): Promise<void> => {
  const queryInterface = sequelize.getQueryInterface();
  const constraint = {
    type: 'foreign key' as const,
    name: foreignKey.name,
    fields: [...foreignKey.columns],
    references: { table: foreignKey.table, field: foreignKey.referencedColumns[0]! },
  };
  try {
    await queryInterface.addConstraint(table, {
      ...constraint,
      onDelete: foreignKey.onDelete,
      onUpdate: foreignKey.onUpdate,
    });
  } catch (error) {
    // SQL Server refuses a cascade that could reach a table by two paths (error 1785).
    if (sequelize.getDialect() !== 'mssql') {
      throw error;
    }
    logger.warn('Server', `Foreign key ${foreignKey.name} added without cascade: ${(error as Error).message}`);
    await queryInterface.addConstraint(table, { ...constraint, onDelete: 'NO ACTION', onUpdate: 'NO ACTION' });
  }
};

const addTableIndex = (sequelize: Sequelize, table: string, index: ControlPlaneIndex): Promise<void> =>
  sequelize.getQueryInterface().addIndex(table, {
    name: index.name,
    unique: index.unique,
    fields: indexFields(index),
    ...(index.whereNotNull && sequelize.getDialect() === 'mssql' ? { where: { [index.whereNotNull]: { [Op.ne]: null } } } : {}),
  });

/**
 * Adds these model columns to an existing table that lacks them, and the listed indexes that use them. A required
 * column gets its model default in the existing rows; one without a default is added as nullable. Only for the
 * databases `changes/*.sql` does not cover: on SQL Server a numbered change does this.
 */
export const addMissingColumns = async (
  getModel: (sequelize: Sequelize) => ModelStatic<Model>,
  columns: readonly string[],
  sequelize: Sequelize = getControlPlaneSequelize(),
): Promise<void> => {
  if (sequelize.getDialect() === 'mssql') return;
  const queryInterface = sequelize.getQueryInterface();
  const model = getModel(sequelize);
  const table = tableNameOf(model);
  if (!(await queryInterface.tableExists(table))) return;
  const existing = await queryInterface.describeTable(table);
  for (const [key, attribute] of Object.entries(model.getAttributes())) {
    const column = attribute.field ?? key;
    if (columns.includes(column) && !(column in existing)) {
      const required = attribute.allowNull === false && attribute.defaultValue !== undefined;
      await queryInterface.addColumn(table, column, {
        type: attribute.type,
        allowNull: !required,
        ...(required ? { defaultValue: attribute.defaultValue } : {}),
      });
    }
  }
  const indexNames = new Set(((await queryInterface.showIndex(table)) as Array<{ name: string }>).map((index) => index.name));
  for (const index of CONTROL_PLANE_TABLE_CONSTRAINTS[table]!.indexes) {
    if (!indexNames.has(index.name) && index.columns.some((column) => columns.includes(column.split(' ')[0]!))) {
      await addTableIndex(sequelize, table, index);
    }
  }
};

/**
 * Creates the control-plane tables of {@link CONTROL_PLANE_TABLE_MODELS} that are missing, with their
 * indexes and foreign keys. An existing table is left as it is: schema changes to it go through
 * `changes/*.sql`. Returns the tables it created. A runtime patch passes only the models it needs.
 */
export const ensureControlPlaneOwnedTables = async (
  sequelize: Sequelize = getControlPlaneSequelize(),
  models: ReadonlyArray<(sequelize: Sequelize) => ModelStatic<Model>> = CONTROL_PLANE_TABLE_MODELS,
): Promise<string[]> => {
  const queryInterface = sequelize.getQueryInterface();
  const inlineForeignKeys = sequelize.getDialect() === 'sqlite';
  const created: string[] = [];

  for (const getModel of models) {
    const model = getModel(sequelize);
    const table = tableNameOf(model);
    if (await queryInterface.tableExists(table)) {
      continue;
    }
    const constraints = CONTROL_PLANE_TABLE_CONSTRAINTS[table];
    if (!constraints) {
      throw new Error(`No constraints are listed for control-plane table ${table}.`);
    }
    await queryInterface.createTable(table, createTableAttributes(model, constraints.foreignKeys, inlineForeignKeys));
    for (const index of constraints.indexes) await addTableIndex(sequelize, table, index);
    created.push(table);
  }

  if (!inlineForeignKeys) {
    for (const table of created) {
      for (const foreignKey of CONTROL_PLANE_TABLE_CONSTRAINTS[table]!.foreignKeys) {
        await addForeignKey(sequelize, table, foreignKey);
      }
    }
  }
  return created;
};
