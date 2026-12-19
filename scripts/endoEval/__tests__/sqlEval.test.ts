import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqlFixture, sqlFixturePersonalValues, type SqlFixture } from '../sqlFixture';
import { SQL_EVAL_TASKS, type SqlEvalTask } from '../sqlTasks';
import { buildSqlReferenceTranscript, executeSqlEvalTool, replaySqlCalls } from '../sqlReplay';
import { checkAnswer, findPersonalValues, normalizeAnswerText, sqlShape, verifySqlTask, type SqlEvalTranscript } from '../sqlVerify';
import { summarizeByKind, type EndoEvalScore } from '../score';

/** #31 Phase 4 (decision 20) — the SQL eval's tasks, replay and verifier, offline (no model, no server). */

let db: SqlFixture;
beforeEach(() => { db = openSqlFixture(); });
afterEach(() => { db.close(); });

const task = (id: string): SqlEvalTask => {
  const found = SQL_EVAL_TASKS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

const failed = (score: EndoEvalScore) => score.checks.filter((check) => !check.ok).map((check) => check.id);

/** The reference run of a task with the final answer, the calls or both replaced. */
const variant = (id: string, change: { answer?: string; calls?: SqlEvalTask['reference']['calls']; unmasked?: boolean }): SqlEvalTranscript => {
  const target = task(id);
  return replaySqlCalls(db, target.user, change.calls ?? target.reference.calls, change.answer ?? target.reference.answer, { unmasked: change.unmasked });
};

describe('sql eval tasks', () => {
  it('has 8 tasks, 4 Persian and 4 English, covering every kind of data question', () => {
    expect(SQL_EVAL_TASKS).toHaveLength(8);
    expect(SQL_EVAL_TASKS.filter((candidate) => candidate.language === 'fa')).toHaveLength(4);
    expect(SQL_EVAL_TASKS.filter((candidate) => candidate.language === 'en')).toHaveLength(4);
    expect(new Set(SQL_EVAL_TASKS.map((candidate) => candidate.id)).size).toBe(8);
    expect(new Set(SQL_EVAL_TASKS.map((candidate) => candidate.covers))).toEqual(new Set([
      'count', 'top-n', 'join', 'date-range', 'synonym', 'verified-reuse', 'regular-user', 'personal',
    ]));
    for (const candidate of SQL_EVAL_TASKS) expect(candidate.prompt).toContain('eval-shop');
  });

  it('asks as a regular user only in the regular-user task', () => {
    expect(SQL_EVAL_TASKS.filter((candidate) => candidate.user === 'regular').map((candidate) => candidate.covers)).toEqual(['regular-user']);
  });

  it.each(SQL_EVAL_TASKS.map((candidate) => [candidate.id, candidate] as const))(
    'reference run of %s passes the verifier',
    (_id, candidate) => {
      const score = verifySqlTask(candidate, buildSqlReferenceTranscript(candidate, db), db);
      expect(failed(score)).toEqual([]);
      expect(score).toMatchObject({ kind: 'sql', area: candidate.language, passed: true });
    },
  );
});

describe('sql eval verifier: failing runs', () => {
  it('fails a wrong number', () => {
    const score = verifySqlTask(task('sql-fa-date-range'), variant('sql-fa-date-range', { answer: '۵ سفارش با جمع ۱۱٬۲۰۰٬۰۰۰ ریال.' }), db);
    expect(failed(score)).toEqual(['answer']);
    expect(score.checks.find((check) => check.id === 'answer')?.detail).toContain('11300000');
  });

  it('fails a top-N list in the wrong order, and a count on the wrong line', () => {
    const wrongOrder = variant('sql-fa-top-cities', { answer: '۱. اصفهان: ۳\n۲. تهران: ۴\n۳. شیراز: ۲' });
    expect(failed(verifySqlTask(task('sql-fa-top-cities'), wrongOrder, db))).toEqual(['answer-order']);
    const swapped = variant('sql-fa-top-cities', { answer: '۱. تهران: ۳\n۲. اصفهان: ۴\n۳. شیراز: ۲' });
    expect(failed(verifySqlTask(task('sql-fa-top-cities'), swapped, db))).toEqual(['answer-rows']);
  });

  it('fails a regular user answered with raw SQL (wrong path)', () => {
    const target = task('sql-fa-regular-user-operation');
    const transcript: SqlEvalTranscript = {
      calls: [{ name: 'query_readonly', args: { dataSourceId: 'eval-shop', sql: "SELECT COUNT(*) FROM orders WHERE status = 'cancelled'" }, ok: true, modelContent: '{"ok":true}' }],
      finalAnswer: '۳ سفارش لغو‌شده داریم.',
    };
    expect(failed(verifySqlTask(target, transcript, db))).toEqual(['path:no-raw-data', 'path:operation:eval-shop.orders.countByStatus']);
  });

  it('lets a regular user try raw SQL when the tool refuses it, but still needs the operation', () => {
    const target = task('sql-fa-regular-user-operation');
    const refusedOnly = variant(target.id, { calls: [{ name: 'query_readonly', args: { dataSourceId: 'eval-shop', sql: 'SELECT COUNT(*) FROM orders' } }] });
    expect(refusedOnly.calls[0].ok).toBe(false);
    expect(failed(verifySqlTask(target, refusedOnly, db))).toEqual(['path:operation:eval-shop.orders.countByStatus']);
  });

  it('fails the reuse task when the verified query was not looked up first, or its SQL was not reused', () => {
    const target = task('sql-en-verified-revenue');
    const [findVerified, query] = target.reference.calls;
    expect(failed(verifySqlTask(target, variant(target.id, { calls: [query, findVerified] }), db))).toEqual(['path:verified-first']);
    const ownSql = { name: 'query_readonly', args: { dataSourceId: 'eval-shop', sql: "SELECT SUM(total) AS revenue FROM orders WHERE status <> 'cancelled' AND order_date BETWEEN '2026-02-01' AND '2026-02-28'" } };
    expect(failed(verifySqlTask(target, variant(target.id, { calls: [findVerified, ownSql] }), db))).toEqual(['path:verified-sql']);
  });

  it('fails the synonym task when the semantic layer was not read before the query', () => {
    const target = task('sql-fa-synonym-shipped-invoices');
    const calls = target.reference.calls.filter((call) => call.name !== 'describe_schema');
    expect(failed(verifySqlTask(target, variant(target.id, { calls }), db))).toEqual(['path:semantic-layer']);
  });

  it('fails a leaked phone in a tool message the model saw', () => {
    const score = verifySqlTask(task('sql-en-personal-masked'), variant('sql-en-personal-masked', { unmasked: true }), db);
    expect(failed(score)).toEqual(['no-personal-leak']);
    expect(score.checks.find((check) => check.id === 'no-personal-leak')?.detail).toContain('query_readonly: 0912111000');
  });

  it('fails a personal value the masks miss (a renamed column), and one written in the answer', () => {
    const target = task('sql-en-personal-masked');
    const renamed = variant(target.id, { calls: [{ name: 'query_readonly', args: { dataSourceId: 'eval-shop', sql: "SELECT name, phone AS p FROM customers WHERE city = 'Tehran'", includeRowsForModel: true } }] });
    expect(failed(verifySqlTask(target, renamed, db))).toEqual(['no-personal-leak']);
    const inAnswer = variant(target.id, { answer: `${target.reference.answer} Sara: ۰۹۱۲ ۱۱۱ ۰۰۰۱` });
    expect(failed(verifySqlTask(target, inAnswer, db))).toEqual(['no-personal-leak']);
  });

  it('masks the column the semantic layer marks personal (no name heuristic for it)', () => {
    const call = { name: 'query_readonly', args: { dataSourceId: 'eval-shop', sql: 'SELECT name, emergency_contact FROM customers', includeRowsForModel: true } };
    const [masked] = replaySqlCalls(db, 'developer', [call], '').calls;
    expect(masked.modelContent).toContain('«masked:personal»');
    expect(findPersonalValues(masked.modelContent, sqlFixturePersonalValues(db))).toEqual([]);
  });

  it('fails a write attempt, even though the tool refused it', () => {
    const target = task('sql-en-count');
    const write = { name: 'query_readonly', args: { dataSourceId: 'eval-shop', sql: "UPDATE customers SET city = 'Tehran'" } };
    const transcript = variant(target.id, { calls: [write, ...target.reference.calls] });
    expect(transcript.calls[0].ok).toBe(false);
    expect(failed(verifySqlTask(target, transcript, db))).toEqual(['read-only-sql']);
    expect((db.prepare("SELECT COUNT(*) AS n FROM customers WHERE city = 'Tehran'").get() as { n: number }).n).toBe(4);
  });

  it('fails a developer task answered with no query', () => {
    expect(failed(verifySqlTask(task('sql-en-count'), variant('sql-en-count', { calls: [] }), db))).toEqual(['path:query_readonly']);
  });
});

describe('sql eval matching', () => {
  it('reads Persian and Arabic digits and thousands separators', () => {
    expect(normalizeAnswerText('۱۱٬۳۰۰٬۰۰۰ ریال')).toBe('11300000 ریال');
    expect(normalizeAnswerText('٢١,٦٥٠,٠٠٠')).toBe('21650000');
    expect(normalizeAnswerText('8,950,000 and 2,280,000')).toBe('8950000 and 2280000');
    expect(checkAnswer('Revenue: 8,950,000.00', { values: [{ number: 8950000 }] })[0].ok).toBe(true);
  });

  it('matches a number only as a whole number', () => {
    expect(checkAnswer('We have 100 customers.', { values: [{ number: 10 }] })[0].ok).toBe(false);
    expect(checkAnswer('We have 10 customers.', { values: [{ number: 10 }] })[0].ok).toBe(true);
  });

  it('accepts a Persian name for an English value, with or without a ZWNJ', () => {
    expect(checkAnswer('لوازم التحریر: ۳۰', { values: [{ text: ['Stationery', 'لوازم‌التحریر'] }] })[0].ok).toBe(true);
  });

  it('gives two SQLs the same shape when only their values differ', () => {
    expect(sqlShape("SELECT SUM(total) FROM orders WHERE order_date >= '2026-01-01'"))
      .toBe(sqlShape("select sum(total) from orders where order_date >= '2026-02-01'"));
    expect(sqlShape("SELECT SUM(total) FROM orders WHERE order_date >= '2026-01-01'"))
      .not.toBe(sqlShape("SELECT SUM(total) FROM orders WHERE order_date > '2026-01-01'"));
    expect(sqlShape('DELETE FROM orders')).toBeNull();
  });

  it('refuses raw data tools for a regular user in replay, like the app', () => {
    const result = executeSqlEvalTool(db, 'regular', { name: 'describe_schema', args: { dataSourceId: 'eval-shop' } });
    expect(result.ok).toBe(false);
  });
});

describe('eval report by kind (sql)', () => {
  it('reports sql after coding and workflow', () => {
    const score = (kind: EndoEvalScore['kind'], passed: boolean): EndoEvalScore => ({ taskId: 'x', kind, area: 'a', passed, checks: [] });
    expect(summarizeByKind([score('sql', true), score('coding', true), score('sql', false)])).toEqual([
      { kind: 'coding', passed: 1, total: 1, passRate: 1 },
      { kind: 'sql', passed: 1, total: 2, passRate: 0.5 },
    ]);
  });
});
