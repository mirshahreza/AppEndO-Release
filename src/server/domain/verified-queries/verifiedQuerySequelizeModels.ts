import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #31 decision 16 — one verified query: the question, how it was answered (`answer_json`: a
 * `SavedOperationReference` or read-only SQL), who verified it and when. That is its whole history;
 * edits to the question, alternates or note set `updated_at` / `updated_by`.
 */
export type VerifiedQueryAttributes = {
  id: string;
  questionText: string;
  questionCulture: string;
  alternateQuestionsJson: string | null;
  answerKind: string;
  answerJson: string;
  operationId: string | null;
  dataSourceId: string | null;
  edgeModelIdsJson: string | null;
  note: string | null;
  verifiedBy: string;
  verifiedAt: Date;
  updatedAt: Date | null;
  updatedBy: string | null;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getVerifiedQueryModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<VerifiedQueryAttributes>> =>
  defineControlPlaneTableModel<Row<VerifiedQueryAttributes>>(sequelize, 'BaseVerifiedQuery', 'base_verified_queries', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    questionText: { type: DataTypes.STRING(2000), allowNull: false, field: 'question_text' },
    questionCulture: { type: DataTypes.STRING(32), allowNull: false, field: 'question_culture' },
    alternateQuestionsJson: { type: DataTypes.TEXT, allowNull: true, field: 'alternate_questions_json' },
    answerKind: { type: DataTypes.STRING(16), allowNull: false, field: 'answer_kind' },
    answerJson: { type: DataTypes.TEXT, allowNull: false, field: 'answer_json' },
    operationId: { type: DataTypes.STRING(200), allowNull: true, field: 'operation_id' },
    dataSourceId: { type: DataTypes.STRING(200), allowNull: true, field: 'data_source_id' },
    edgeModelIdsJson: { type: DataTypes.TEXT, allowNull: true, field: 'edge_model_ids_json' },
    note: { type: DataTypes.STRING(2000), allowNull: true },
    verifiedBy: { type: DataTypes.BIGINT, allowNull: false, field: 'verified_by' },
    verifiedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'verified_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: true, field: 'updated_at' },
    updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
  });
