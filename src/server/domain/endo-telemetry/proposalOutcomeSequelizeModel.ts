import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { controlPlaneSequelizeSyncOptions, getControlPlaneSequelize } from '../../db/controlPlaneSequelize';

/**
 * `base_endo_proposal_outcomes` (#331 P1/P4) — one row per EndO proposal outcome
 * (accept, full rollback, diff-zone revert, pre-apply dismiss) with the optional
 * reject reason tag. Sequelize returns BIGINT as a string on mssql / postgres; the
 * repository converts ids to numbers.
 */

type BigIntColumn = string | number | bigint;

export type ProposalOutcomeRow = {
  id: BigIntColumn;
  outcome: string;
  reasonTag: string | null;
  note: string | null;
  proposalId: string | null;
  applyId: BigIntColumn | null;
  sessionId: BigIntColumn | null;
  changeSetCount: number;
  createdAt: Date;
  createdBy: BigIntColumn | null;
};

type ProposalOutcomeModel = Model<ProposalOutcomeRow, Partial<ProposalOutcomeRow>> & ProposalOutcomeRow;

let cachedModel: ModelStatic<ProposalOutcomeModel> | null = null;
let testSequelize: Sequelize | null = null;

export const configureProposalOutcomeSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
  cachedModel = null;
};

const resolveSequelize = (sequelize?: Sequelize): Sequelize =>
  sequelize ?? testSequelize ?? getControlPlaneSequelize();

export const getProposalOutcomeModel = (sequelize?: Sequelize): ModelStatic<ProposalOutcomeModel> => {
  const db = resolveSequelize(sequelize);
  if (cachedModel && cachedModel.sequelize === db) {
    return cachedModel;
  }
  cachedModel = db.define<ProposalOutcomeModel>(
    'BaseEndoProposalOutcome',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      outcome: { type: DataTypes.STRING(32), allowNull: false },
      reasonTag: { type: DataTypes.STRING(48), allowNull: true, field: 'reason_tag' },
      note: { type: DataTypes.STRING(500), allowNull: true },
      proposalId: { type: DataTypes.STRING(128), allowNull: true, field: 'proposal_id' },
      applyId: { type: DataTypes.BIGINT, allowNull: true, field: 'apply_id' },
      sessionId: { type: DataTypes.BIGINT, allowNull: true, field: 'session_id' },
      changeSetCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'change_set_count' },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at', defaultValue: DataTypes.NOW },
      createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
    },
    {
      tableName: 'base_endo_proposal_outcomes',
      timestamps: false,
      indexes: [
        { name: 'ix_endo_proposal_outcomes_created', fields: ['created_at'] },
        { name: 'ix_endo_proposal_outcomes_outcome_created', fields: ['outcome', 'created_at'] },
      ],
    },
  );
  return cachedModel;
};

export const ensureProposalOutcomeTables = async (sequelize?: Sequelize): Promise<void> => {
  const db = resolveSequelize(sequelize);
  await getProposalOutcomeModel(db).sync(controlPlaneSequelizeSyncOptions(db));
};
