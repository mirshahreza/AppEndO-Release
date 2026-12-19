import { Op, type Sequelize } from 'sequelize';
import type { SavedOperationReference } from '../../../shared/api/contracts/api-catalog/types';
import type { VerifiedQuery, VerifiedQueryAnswer } from '../../../shared/api/contracts/verified-queries';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getUserModel } from '../users/userSequelizeModels';
import { getVerifiedQueryModel, type VerifiedQueryAttributes } from './verifiedQuerySequelizeModels';

/** #31 decision 16 — the one write path of `base_verified_queries`. */

let testSequelize: Sequelize | null = null;

export const configureVerifiedQuerySequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const model = () => getVerifiedQueryModel(db());

/** Most rows read at once: the library is a curated list, not a log. */
export const VERIFIED_QUERY_LIST_LIMIT = 2000;

const parseJson = <T,>(raw: string | null | undefined): T | undefined => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
};

const stringList = (raw: string | null | undefined): string[] | undefined => {
  const parsed = parseJson<unknown>(raw);
  if (!Array.isArray(parsed)) return undefined;
  const items = parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  return items.length > 0 ? items : undefined;
};

const toAnswer = (row: Pick<VerifiedQueryAttributes, 'answerKind' | 'answerJson'>): VerifiedQueryAnswer | null => {
  const parsed = parseJson<Record<string, unknown>>(row.answerJson);
  if (!parsed) return null;
  if (row.answerKind === 'operation' && parsed.reference && typeof parsed.reference === 'object') {
    return { kind: 'operation', reference: parsed.reference as SavedOperationReference };
  }
  if (row.answerKind === 'sql' && typeof parsed.dataSourceId === 'string' && typeof parsed.sql === 'string') {
    return { kind: 'sql', dataSourceId: parsed.dataSourceId, sql: parsed.sql };
  }
  return null;
};

const toVerifiedQuery = (row: VerifiedQueryAttributes): VerifiedQuery | null => {
  const answer = toAnswer(row);
  if (!answer) return null;
  const alternates = stringList(row.alternateQuestionsJson);
  const edgeModelIds = stringList(row.edgeModelIdsJson);
  return {
    id: fromDbId(row.id),
    question: { text: row.questionText, culture: row.questionCulture },
    ...(alternates ? { alternateQuestions: alternates } : {}),
    answer,
    ...(edgeModelIds ? { edgeModelIds } : {}),
    verifiedBy: fromDbId(row.verifiedBy),
    verifiedAt: fromDbDate(row.verifiedAt)?.toISOString() ?? '',
    ...(row.note ? { note: row.note } : {}),
    updatedAt: fromDbDate(row.updatedAt)?.toISOString() ?? null,
  };
};

const jsonList = (items: readonly string[] | undefined): string | null => (items && items.length > 0 ? JSON.stringify(items) : null);

export type CreateVerifiedQueryRow = {
  question: { text: string; culture: string };
  alternateQuestions?: readonly string[];
  answer: VerifiedQueryAnswer;
  edgeModelIds?: readonly string[];
  note?: string | null;
  verifiedBy: number;
  verifiedAt?: Date;
};

export const createVerifiedQuery = async (input: CreateVerifiedQueryRow): Promise<VerifiedQuery> => {
  const answerJson = input.answer.kind === 'operation'
    ? JSON.stringify({ reference: input.answer.reference })
    : JSON.stringify({ dataSourceId: input.answer.dataSourceId, sql: input.answer.sql });
  const created = await model().create({
    questionText: input.question.text,
    questionCulture: input.question.culture,
    alternateQuestionsJson: jsonList(input.alternateQuestions),
    answerKind: input.answer.kind,
    answerJson,
    operationId: input.answer.kind === 'operation' ? input.answer.reference.operationId : null,
    dataSourceId: input.answer.kind === 'sql' ? input.answer.dataSourceId : null,
    edgeModelIdsJson: jsonList(input.edgeModelIds),
    note: input.note?.trim() || null,
    verifiedBy: toDbBigint(input.verifiedBy),
    verifiedAt: input.verifiedAt ?? new Date(),
  });
  const saved = toVerifiedQuery(created.get({ plain: true }) as VerifiedQueryAttributes);
  if (!saved) throw new Error('The verified query could not be read back.');
  return saved;
};

export const getVerifiedQuery = async (id: number): Promise<VerifiedQuery | null> => {
  const row = await model().findOne({ where: { id: toDbBigint(id) }, raw: true });
  return row ? toVerifiedQuery(row as VerifiedQueryAttributes) : null;
};

/** Every verified query, newest first; `answerKinds` limits the kinds read. */
export const listVerifiedQueries = async (options: { answerKinds?: readonly string[] } = {}): Promise<VerifiedQuery[]> => {
  const rows = await model().findAll({
    ...(options.answerKinds ? { where: { answerKind: { [Op.in]: [...options.answerKinds] } } } : {}),
    order: [['verifiedAt', 'DESC'], ['id', 'DESC']],
    limit: VERIFIED_QUERY_LIST_LIMIT,
    raw: true,
  });
  return (rows as VerifiedQueryAttributes[]).map(toVerifiedQuery).filter((item): item is VerifiedQuery => item !== null);
};

export type UpdateVerifiedQueryRow = {
  questionText?: string;
  alternateQuestions?: readonly string[];
  note?: string | null;
  updatedBy: number;
};

export const updateVerifiedQuery = async (id: number, input: UpdateVerifiedQueryRow): Promise<VerifiedQuery | null> => {
  const values: Partial<VerifiedQueryAttributes> = {
    updatedAt: new Date(),
    updatedBy: toDbBigint(input.updatedBy),
  };
  if (input.questionText !== undefined) values.questionText = input.questionText;
  if (input.alternateQuestions !== undefined) values.alternateQuestionsJson = jsonList(input.alternateQuestions);
  if (input.note !== undefined) values.note = input.note?.trim() || null;
  const [count] = await model().update(values, { where: { id: toDbBigint(id) } });
  return count > 0 ? getVerifiedQuery(id) : null;
};

export const deleteVerifiedQuery = async (id: number): Promise<boolean> => (
  (await model().destroy({ where: { id: toDbBigint(id) } })) > 0
);

/** Usernames of the given users, for the list's Verified by column. */
export const verifierNames = async (userIds: readonly number[]): Promise<Map<number, string>> => {
  const ids = [...new Set(userIds)].filter((id) => id > 0);
  if (ids.length === 0) return new Map();
  const rows = await getUserModel(db()).findAll({
    where: { id: { [Op.in]: ids.map((id) => toDbBigint(id)) } },
    attributes: ['id', 'username'],
    raw: true,
  });
  return new Map((rows as Array<{ id: unknown; username: string }>).map((row) => [fromDbId(row.id), row.username]));
};
