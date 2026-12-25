import {
  fn,
  literal,
  UniqueConstraintError,
  type Attributes,
  type CreationAttributes,
  type FindOptions,
  type Model,
  type ModelAttributes,
  type ModelStatic,
  type Sequelize,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

/**
 * Sequelize model for a control-plane table listed in CONTROL_PLANE_TABLE_MODELS.
 *
 * Init creates the table from the model when it is missing (`ensureControlPlaneOwnedTables`); a change
 * to an existing table ships as a numbered changes/*.sql file. Never call `sync()` on these models.
 */
export const defineControlPlaneTableModel = <M extends Model>(
  sequelize: Sequelize,
  modelName: string,
  tableName: string,
  attributes: ModelAttributes<M>,
): ModelStatic<M> => {
  if (sequelize.isDefined(modelName)) {
    return sequelize.model(modelName) as ModelStatic<M>;
  }
  return sequelize.define<M>(modelName, attributes, { tableName, timestamps: false });
};

/**
 * Update the row matched by `where`, or create it with `where` + `create` values.
 *
 * Looks the row up first instead of trusting the update's affected-row count, which MySQL reports
 * as 0 when the values did not change.
 *
 * When another request creates the same row between the lookup and the insert, the insert breaks the
 * unique key and the row is updated instead. Inside a transaction the error is thrown: the failed
 * insert may have ended that transaction, so only its owner can retry.
 */
export const updateOrCreateRow = async <M extends Model>(
  model: ModelStatic<M>,
  where: Record<string, unknown>,
  create: Record<string, unknown>,
  update: Record<string, unknown>,
  transaction?: Transaction,
): Promise<'created' | 'updated'> => {
  const existing = await model.findOne({ where: where as WhereOptions, transaction, raw: true });
  if (existing) {
    await model.update(update as never, { where: where as WhereOptions, transaction });
    return 'updated';
  }
  try {
    await model.create({ ...where, ...create } as never, { transaction });
    return 'created';
  } catch (error) {
    if (transaction || !(error instanceof UniqueConstraintError)) throw error;
    const [updated] = await model.update(update as never, { where: where as WhereOptions });
    // No row under `where`: the insert broke another unique key, so this is not the same row.
    if (updated === 0 && !(await model.findOne({ where: where as WhereOptions, raw: true }))) throw error;
    return 'updated';
  }
};

/** Insert one row and return it as a plain object, column defaults included. */
export const createRow = async <M extends Model>(
  model: ModelStatic<M>,
  values: Record<string, unknown>,
  transaction?: Transaction,
): Promise<Attributes<M>> => {
  const created = await model.create(values as CreationAttributes<M>, { transaction });
  return created.get({ plain: true }) as Attributes<M>;
};

/** Insert several rows; returns how many were inserted. */
export const createRows = async <M extends Model>(
  model: ModelStatic<M>,
  rows: ReadonlyArray<Record<string, unknown>>,
  transaction?: Transaction,
): Promise<{ count: number }> => {
  if (rows.length === 0) return { count: 0 };
  await model.bulkCreate(rows as CreationAttributes<M>[], { transaction });
  return { count: rows.length };
};

/** Update every row matched by `where`; returns how many rows matched. */
export const updateRows = async <M extends Model>(
  model: ModelStatic<M>,
  values: Record<string, unknown>,
  where: WhereOptions<Attributes<M>>,
  transaction?: Transaction,
): Promise<{ count: number }> => {
  const [count] = await model.update(values as never, { where, transaction });
  return { count };
};

/** Update the one row matched by `where` and return it; throws when no row matched. */
export const updateRowOrThrow = async <M extends Model>(
  model: ModelStatic<M>,
  values: Record<string, unknown>,
  where: WhereOptions<Attributes<M>>,
  transaction?: Transaction,
): Promise<Attributes<M>> => {
  const { count } = await updateRows(model, values, where, transaction);
  const row = count > 0 ? await model.findOne({ where, transaction, raw: true }) : null;
  if (!row) throw new Error(`No ${model.name} row matched the update.`);
  return row as Attributes<M>;
};

/** Delete every row matched by `where`; returns how many were deleted. */
export const deleteRows = async <M extends Model>(
  model: ModelStatic<M>,
  where: WhereOptions<Attributes<M>>,
  transaction?: Transaction,
): Promise<{ count: number }> => ({ count: await model.destroy({ where, transaction }) });

/** Find one row as a plain object; throws when there is none. */
export const findRowOrThrow = async <M extends Model>(
  model: ModelStatic<M>,
  options: FindOptions<Attributes<M>>,
): Promise<Attributes<M>> => {
  const row = await model.findOne({ ...options, raw: true });
  if (!row) throw new Error(`No ${model.name} row found.`);
  return row as Attributes<M>;
};

/** `column = column + by` for an update; `column` is the database column name. */
export const incrementColumn = (column: string, by: number = 1) => literal(`${column} + ${Number(by)}`);

/** Row counts per value of `attribute` among the rows matched by `where`, keyed by the value as a string. */
export const countRowsBy = async <M extends Model>(
  model: ModelStatic<M>,
  attribute: keyof Attributes<M> & string,
  where: WhereOptions<Attributes<M>>,
  transaction?: Transaction,
): Promise<Map<string, number>> => {
  const column = model.getAttributes()[attribute]?.field ?? attribute;
  const rows = (await model.findAll({
    attributes: [attribute, [fn('COUNT', literal('*')), 'rowCount']],
    where,
    group: [column],
    raw: true,
    transaction,
  })) as unknown as Array<Record<string, unknown>>;
  return new Map(rows.map((row) => [String(row[attribute]), Number(row.rowCount)]));
};

/** `updateOrCreateRow`, then return the row as it now stands. `where` must name one row. */
export const upsertRow = async <M extends Model>(
  model: ModelStatic<M>,
  where: Record<string, unknown>,
  create: Record<string, unknown>,
  update: Record<string, unknown>,
  transaction?: Transaction,
): Promise<Attributes<M>> => {
  await updateOrCreateRow(model, where, create, update, transaction);
  return findRowOrThrow(model, { where: where as WhereOptions<Attributes<M>>, transaction });
};
