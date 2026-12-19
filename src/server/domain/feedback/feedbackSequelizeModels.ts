import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { controlPlaneSequelizeSyncOptions, getControlPlaneSequelize } from '../../db/controlPlaneSequelize';

/**
 * Embedded Feedback tables (p-65 EFB). Moved to Sequelize in #445; the table, column and
 * index names are the original ones, so existing databases keep working unchanged.
 * Sequelize returns BIGINT as a string on mssql / postgres — feedbackRepository converts ids.
 */

const USERS_TABLE = 'base_users';
const FEEDBACK_TABLE = 'base_app_feedback';
const MESSAGES_TABLE = 'base_app_feedback_messages';
const VOTES_TABLE = 'base_app_feedback_votes';

type BigIntColumn = string | number | bigint;

export type FeedbackTicketAttributes = {
  id: BigIntColumn;
  type: string;
  status: string;
  priority: string;
  surfaceKind: string | null;
  surfaceKey: string | null;
  title: string;
  submittedAt: Date;
  submitterUserId: BigIntColumn | null;
  anonymousContactJson: string | null;
  assigneeUserId: BigIntColumn | null;
  assigneeRoleName: string | null;
  routingRuleId: string | null;
  routedAt: Date | null;
  manuallyAssignedByUserId: BigIntColumn | null;
  claimedAt: Date | null;
  claimedByUserId: BigIntColumn | null;
  portalSlug: string | null;
  pageKey: string | null;
  route: string | null;
  metadataJson: string | null;
  messageCount: number;
  lastMessageAt: Date | null;
  duplicateOfId: BigIntColumn | null;
  deferredUntil: Date | null;
  needsInfoAt: Date | null;
  needsInfoRemindedAt: Date | null;
  resolvedAt: Date | null;
  resolvedByUserId: BigIntColumn | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export type FeedbackMessageAttributes = {
  id: BigIntColumn;
  feedbackId: BigIntColumn;
  kind: string;
  body: string;
  authorUserId: BigIntColumn | null;
  createdAt: Date;
};

export type FeedbackAttachmentAttributes = {
  id: BigIntColumn;
  feedbackId: BigIntColumn | null;
  messageId: BigIntColumn | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedByUserId: BigIntColumn | null;
  stagedSessionKey: string | null;
  createdAt: Date;
};

export type FeedbackReadCursorAttributes = {
  feedbackId: BigIntColumn;
  userId: BigIntColumn;
  lastReadMessageId: BigIntColumn | null;
  updatedAt: Date;
};

/** One +1 per user per ticket (#438; the +1 UI comes with #439). */
export type FeedbackVoteAttributes = {
  feedbackId: BigIntColumn;
  userId: BigIntColumn;
  createdAt: Date;
};

type ModelOf<T extends object> = Model<T, Partial<T>> & T;

export type FeedbackTicketModel = ModelOf<FeedbackTicketAttributes>;
export type FeedbackMessageModel = ModelOf<FeedbackMessageAttributes>;
export type FeedbackAttachmentModel = ModelOf<FeedbackAttachmentAttributes>;
export type FeedbackReadCursorModel = ModelOf<FeedbackReadCursorAttributes>;
export type FeedbackVoteModel = ModelOf<FeedbackVoteAttributes>;

type FeedbackModels = {
  ticket: ModelStatic<FeedbackTicketModel>;
  message: ModelStatic<FeedbackMessageModel>;
  attachment: ModelStatic<FeedbackAttachmentModel>;
  readCursor: ModelStatic<FeedbackReadCursorModel>;
  vote: ModelStatic<FeedbackVoteModel>;
};

/** Inline foreign key to another table. The original schema used NO ACTION on update everywhere. */
const inlineFk = (table: string, onDelete: 'CASCADE' | 'NO ACTION') => ({
  references: { model: table, key: 'id' },
  onDelete,
  onUpdate: 'NO ACTION',
});

type NamedForeignKey = {
  table: string;
  name: string;
  column: string;
  refTable: string;
  onDelete: 'CASCADE' | 'NO ACTION';
};

/**
 * SQL Server foreign keys, with their original names. Sequelize cannot name an inline
 * reference, so on mssql the keys are added by name after the tables exist: older databases
 * already have them (no-op), and a new database gets the same names.
 */
const MSSQL_NAMED_FOREIGN_KEYS: readonly NamedForeignKey[] = [
  ...(['submitter_user_id', 'assignee_user_id', 'claimed_by_user_id', 'resolved_by_user_id', 'manually_assigned_by_user_id'] as const)
    .map((column) => ({
      table: 'base_app_feedback',
      name: `base_app_feedback_${column}_fkey`,
      column,
      refTable: USERS_TABLE,
      onDelete: 'NO ACTION' as const,
    })),
  {
    table: 'base_app_feedback', name: 'base_app_feedback_duplicate_of_id_fkey',
    column: 'duplicate_of_id', refTable: FEEDBACK_TABLE, onDelete: 'NO ACTION',
  },
  {
    table: 'base_app_feedback_messages', name: 'base_app_feedback_messages_feedback_id_fkey',
    column: 'feedback_id', refTable: FEEDBACK_TABLE, onDelete: 'CASCADE',
  },
  {
    table: 'base_app_feedback_messages', name: 'base_app_feedback_messages_author_user_id_fkey',
    column: 'author_user_id', refTable: USERS_TABLE, onDelete: 'NO ACTION',
  },
  {
    table: 'base_app_feedback_attachments', name: 'base_app_feedback_attachments_feedback_id_fkey',
    column: 'feedback_id', refTable: FEEDBACK_TABLE, onDelete: 'NO ACTION',
  },
  {
    table: 'base_app_feedback_attachments', name: 'base_app_feedback_attachments_message_id_fkey',
    column: 'message_id', refTable: MESSAGES_TABLE, onDelete: 'CASCADE',
  },
  {
    table: 'base_app_feedback_attachments', name: 'base_app_feedback_attachments_uploaded_by_user_id_fkey',
    column: 'uploaded_by_user_id', refTable: USERS_TABLE, onDelete: 'NO ACTION',
  },
  {
    table: 'base_app_feedback_read_cursors', name: 'base_app_feedback_read_cursors_feedback_id_fkey',
    column: 'feedback_id', refTable: FEEDBACK_TABLE, onDelete: 'CASCADE',
  },
  {
    table: 'base_app_feedback_read_cursors', name: 'base_app_feedback_read_cursors_user_id_fkey',
    column: 'user_id', refTable: USERS_TABLE, onDelete: 'NO ACTION',
  },
  {
    table: VOTES_TABLE, name: 'base_app_feedback_votes_feedback_id_fkey',
    column: 'feedback_id', refTable: FEEDBACK_TABLE, onDelete: 'CASCADE',
  },
  {
    table: VOTES_TABLE, name: 'base_app_feedback_votes_user_id_fkey',
    column: 'user_id', refTable: USERS_TABLE, onDelete: 'NO ACTION',
  },
];

const addMssqlNamedForeignKeys = async (sequelize: Sequelize, table: string): Promise<void> => {
  for (const key of MSSQL_NAMED_FOREIGN_KEYS.filter((entry) => entry.table === table)) {
    await sequelize.query(
      `IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'${key.name}')
  ALTER TABLE dbo.[${key.table}] ADD CONSTRAINT [${key.name}] FOREIGN KEY ([${key.column}])
    REFERENCES dbo.[${key.refTable}] ([id]) ON DELETE ${key.onDelete} ON UPDATE NO ACTION;`,
    );
  }
};

let cachedModels: FeedbackModels | null = null;
let cachedFor: Sequelize | null = null;

const defineFeedbackModels = (sequelize: Sequelize): FeedbackModels => {
  const namedForeignKeys = sequelize.getDialect() === 'mssql';
  const fk = (table: string, onDelete: 'CASCADE' | 'NO ACTION') => (
    namedForeignKeys ? {} : inlineFk(table, onDelete)
  );
  const ticket = sequelize.define<FeedbackTicketModel>(
    'BaseAppFeedback',
    {
      id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
      /** Base Info Subject code under `100.3.*` (column name kept as `type`). */
      type: { type: DataTypes.STRING(191), allowNull: false },
      status: { type: DataTypes.STRING(191), allowNull: false, defaultValue: 'NEW' },
      priority: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'NORMAL' },
      surfaceKind: { type: DataTypes.STRING(16), allowNull: true, field: 'surface_kind' },
      surfaceKey: { type: DataTypes.STRING(256), allowNull: true, field: 'surface_key' },
      title: { type: DataTypes.STRING(1000), allowNull: false },
      submittedAt: {
        type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'submitted_at',
      },
      submitterUserId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'submitter_user_id', ...fk(USERS_TABLE, 'NO ACTION'),
      },
      anonymousContactJson: { type: DataTypes.TEXT, allowNull: true, field: 'anonymous_contact_json' },
      assigneeUserId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'assignee_user_id', ...fk(USERS_TABLE, 'NO ACTION'),
      },
      assigneeRoleName: { type: DataTypes.STRING(191), allowNull: true, field: 'assignee_role_name' },
      routingRuleId: { type: DataTypes.STRING(1000), allowNull: true, field: 'routing_rule_id' },
      routedAt: { type: DataTypes.DATE, allowNull: true, field: 'routed_at' },
      manuallyAssignedByUserId: {
        type: DataTypes.BIGINT,
        allowNull: true,
        field: 'manually_assigned_by_user_id',
        ...fk(USERS_TABLE, 'NO ACTION'),
      },
      claimedAt: { type: DataTypes.DATE, allowNull: true, field: 'claimed_at' },
      claimedByUserId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'claimed_by_user_id', ...fk(USERS_TABLE, 'NO ACTION'),
      },
      portalSlug: { type: DataTypes.STRING(1000), allowNull: true, field: 'portal_slug' },
      pageKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'page_key' },
      route: { type: DataTypes.STRING(1000), allowNull: true },
      metadataJson: { type: DataTypes.TEXT, allowNull: true, field: 'metadata_json' },
      messageCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'message_count' },
      lastMessageAt: { type: DataTypes.DATE, allowNull: true, field: 'last_message_at' },
      duplicateOfId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'duplicate_of_id', ...fk(FEEDBACK_TABLE, 'NO ACTION'),
      },
      deferredUntil: { type: DataTypes.DATE, allowNull: true, field: 'deferred_until' },
      needsInfoAt: { type: DataTypes.DATE, allowNull: true, field: 'needs_info_at' },
      needsInfoRemindedAt: { type: DataTypes.DATE, allowNull: true, field: 'needs_info_reminded_at' },
      resolvedAt: { type: DataTypes.DATE, allowNull: true, field: 'resolved_at' },
      resolvedByUserId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'resolved_by_user_id', ...fk(USERS_TABLE, 'NO ACTION'),
      },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
    {
      tableName: 'base_app_feedback',
      timestamps: false,
      indexes: [
        {
          name: 'idx_app_feedback_status_submitted',
          fields: ['status', { name: 'submitted_at', order: 'DESC' }],
        },
        { name: 'idx_app_feedback_submitter', fields: ['submitter_user_id'] },
        { name: 'idx_app_feedback_assignee_user', fields: ['assignee_user_id'] },
        { name: 'idx_app_feedback_assignee_role', fields: ['assignee_role_name'] },
        { name: 'idx_app_feedback_subject', fields: ['type'] },
        { name: 'idx_app_feedback_last_message', fields: [{ name: 'last_message_at', order: 'DESC' }] },
      ],
    },
  );

  const message = sequelize.define<FeedbackMessageModel>(
    'BaseAppFeedbackMessage',
    {
      id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
      feedbackId: {
        type: DataTypes.BIGINT, allowNull: false, field: 'feedback_id', ...fk(FEEDBACK_TABLE, 'CASCADE'),
      },
      kind: { type: DataTypes.STRING(1000), allowNull: false },
      body: { type: DataTypes.TEXT, allowNull: false },
      authorUserId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'author_user_id', ...fk(USERS_TABLE, 'NO ACTION'),
      },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
    {
      tableName: 'base_app_feedback_messages',
      timestamps: false,
      indexes: [
        { name: 'idx_app_feedback_messages_feedback_created', fields: ['feedback_id', 'created_at'] },
        {
          name: 'idx_app_feedback_messages_author',
          fields: ['author_user_id', { name: 'created_at', order: 'DESC' }],
        },
      ],
    },
  );

  const attachment = sequelize.define<FeedbackAttachmentModel>(
    'BaseAppFeedbackAttachment',
    {
      id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
      feedbackId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'feedback_id', ...fk(FEEDBACK_TABLE, 'NO ACTION'),
      },
      messageId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'message_id', ...fk(MESSAGES_TABLE, 'CASCADE'),
      },
      fileName: { type: DataTypes.STRING(1000), allowNull: false, field: 'file_name' },
      mimeType: { type: DataTypes.STRING(1000), allowNull: false, field: 'mime_type' },
      sizeBytes: { type: DataTypes.INTEGER, allowNull: false, field: 'size_bytes' },
      storageKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'storage_key' },
      uploadedByUserId: {
        type: DataTypes.BIGINT, allowNull: true, field: 'uploaded_by_user_id', ...fk(USERS_TABLE, 'NO ACTION'),
      },
      /** Indexed, so 191 keeps the utf8mb4 index inside the MySQL key limit (keys are ≤ 120 chars). */
      stagedSessionKey: { type: DataTypes.STRING(191), allowNull: true, field: 'staged_session_key' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
    {
      tableName: 'base_app_feedback_attachments',
      timestamps: false,
      indexes: [
        { name: 'idx_app_feedback_attachments_message', fields: ['message_id'] },
        { name: 'idx_app_feedback_attachments_feedback', fields: ['feedback_id'] },
        { name: 'idx_app_feedback_attachments_staged', fields: ['staged_session_key'] },
      ],
    },
  );

  const readCursor = sequelize.define<FeedbackReadCursorModel>(
    'BaseAppFeedbackReadCursor',
    {
      feedbackId: {
        type: DataTypes.BIGINT,
        allowNull: false,
        primaryKey: true,
        field: 'feedback_id',
        ...fk(FEEDBACK_TABLE, 'CASCADE'),
      },
      userId: {
        type: DataTypes.BIGINT,
        allowNull: false,
        primaryKey: true,
        field: 'user_id',
        ...fk(USERS_TABLE, 'NO ACTION'),
      },
      lastReadMessageId: { type: DataTypes.BIGINT, allowNull: true, field: 'last_read_message_id' },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
    {
      tableName: 'base_app_feedback_read_cursors',
      timestamps: false,
    },
  );

  const vote = sequelize.define<FeedbackVoteModel>(
    'BaseAppFeedbackVote',
    {
      feedbackId: {
        type: DataTypes.BIGINT,
        allowNull: false,
        primaryKey: true,
        field: 'feedback_id',
        ...fk(FEEDBACK_TABLE, 'CASCADE'),
      },
      userId: {
        type: DataTypes.BIGINT,
        allowNull: false,
        primaryKey: true,
        field: 'user_id',
        ...fk(USERS_TABLE, 'NO ACTION'),
      },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
    {
      tableName: VOTES_TABLE,
      timestamps: false,
      indexes: [{ name: 'idx_app_feedback_votes_user', fields: ['user_id'] }],
    },
  );

  return { ticket, message, attachment, readCursor, vote };
};

export const getFeedbackModels = (sequelize: Sequelize = getControlPlaneSequelize()): FeedbackModels => {
  if (cachedModels && cachedFor === sequelize) {
    return cachedModels;
  }
  cachedModels = defineFeedbackModels(sequelize);
  cachedFor = sequelize;
  return cachedModels;
};

/**
 * Creates the feedback tables when they are missing, parents first so the foreign
 * keys resolve: feedback → messages → attachments → read cursors → votes.
 *
 * Create-only, also in development: older databases created these tables with NVARCHAR(1000)
 * strings, and the development `alter` would shrink indexed columns such as `type` to 191,
 * which SQL Server refuses while an index depends on the column. Existing tables keep their
 * columns; a new database gets the sizes above.
 */
export const ensureFeedbackTables = async (
  sequelize: Sequelize = getControlPlaneSequelize(),
): Promise<void> => {
  const models = getFeedbackModels(sequelize);
  const { alter: _noAlterOnExistingTables, ...sync } = controlPlaneSequelizeSyncOptions(sequelize);
  const mssql = sequelize.getDialect() === 'mssql';
  for (const model of [models.ticket, models.message, models.attachment, models.readCursor, models.vote]) {
    await model.sync(sync);
    if (mssql) await addMssqlNamedForeignKeys(sequelize, model.getTableName() as string);
  }
};
