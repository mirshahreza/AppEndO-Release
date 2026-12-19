import { SQL_EVAL_DATA_SOURCE_ID, SQL_EVAL_PERSIAN_NAMES, type SqlFixture } from './sqlFixture';

/**
 * #31 Phase 4 (decision 20) — SQL / data-question eval tasks: a data question in chat (Persian or
 * English) over the fixed shop fixture (sqlFixture.ts) must end in an answer that holds the right
 * values, reached on the right path, with no write and no personal value shown to the model.
 * Scored by sqlVerify.ts from the run's transcript (tool calls, what the model saw, final answer).
 *
 * The expected values are computed from the fixture by each task's `expected`, never written by
 * hand; the reference answers are written by hand and must agree with them.
 */

/** A number, or a text with the spellings an answer may use (English and Persian). */
export type SqlEvalValue = { number: number } | { text: readonly string[] };

export type SqlEvalExpectation = {
  /** Values the final answer must hold. */
  values: SqlEvalValue[];
  /** The values must appear in this order (a top-N list). */
  ordered?: boolean;
  /** Label and number pairs that must appear on the same line of the answer (a per-group result). */
  rows?: Array<[SqlEvalValue, SqlEvalValue]>;
};

export type SqlEvalPath = {
  /** A `query_readonly` call succeeded (developer tasks). */
  readOnlySql?: boolean;
  /** No raw data tool (query_readonly, describe_schema, …) succeeded (regular-user tasks). */
  noRawData?: boolean;
  /** `run_operation` succeeded with this operation id. */
  operationId?: string;
  /** `find_verified_queries` ran before the first query or operation. */
  verifiedFirst?: boolean;
  /** A successful `query_readonly` ran the SQL of this verified query, changed only in its values. */
  verifiedSqlId?: number;
  /** The semantic layer was read (`describe_schema` or `find_operations`) before the first query. */
  semanticLayer?: boolean;
};

export type SqlEvalToolCall = { name: string; args: Record<string, unknown> };

export type SqlEvalTask = {
  id: string;
  language: 'fa' | 'en';
  /** Who asks: raw SQL is for admins and developers only. */
  user: 'developer' | 'regular';
  /** What the task covers. */
  covers: 'count' | 'top-n' | 'join' | 'date-range' | 'synonym' | 'verified-reuse' | 'regular-user' | 'personal';
  prompt: string;
  expected: (db: SqlFixture) => SqlEvalExpectation;
  path: SqlEvalPath;
  /** A known-good run: the tool calls (replayed against the fixture) and the final answer. */
  reference: { calls: SqlEvalToolCall[]; answer: string };
};

const DS = SQL_EVAL_DATA_SOURCE_ID;

const num = (value: unknown): SqlEvalValue => ({ number: Number(value) });
/** An English fixture value and its Persian name, when it has one. */
const text = (value: unknown): SqlEvalValue => {
  const english = String(value);
  const persian = SQL_EVAL_PERSIAN_NAMES[english];
  return { text: persian ? [english, persian] : [english] };
};

const all = <T = Record<string, unknown>>(db: SqlFixture, sql: string): T[] => db.prepare(sql).all() as T[];
const one = <T = Record<string, unknown>>(db: SqlFixture, sql: string): T => db.prepare(sql).get() as T;

const query = (sql: string, includeRowsForModel = false): SqlEvalToolCall => ({
  name: 'query_readonly',
  args: { dataSourceId: DS, sql, ...(includeRowsForModel ? { includeRowsForModel: true } : {}) },
});
const findVerified = (question: string): SqlEvalToolCall => ({ name: 'find_verified_queries', args: { question } });

export const SQL_EVAL_TASKS: SqlEvalTask[] = [
  {
    id: 'sql-en-count',
    language: 'en',
    user: 'developer',
    covers: 'count',
    prompt: 'How many customers do we have in the eval-shop data source?',
    expected: (db) => ({ values: [num(one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM customers').n)] }),
    path: { readOnlySql: true },
    reference: {
      calls: [findVerified('How many customers do we have?'), query('SELECT COUNT(*) AS customer_count FROM customers')],
      answer: 'You have 10 customers.',
    },
  },
  {
    id: 'sql-fa-top-cities',
    language: 'fa',
    user: 'developer',
    covers: 'top-n',
    prompt: 'در منبع داده eval-shop سه شهری که بیشترین تعداد مشتری را دارند به ترتیب با تعدادشان بگو.',
    expected: (db) => {
      const top = all<{ city: string; n: number }>(db, 'SELECT city, COUNT(*) AS n FROM customers GROUP BY city ORDER BY n DESC, city LIMIT 3');
      return { values: top.map((row) => text(row.city)), ordered: true, rows: top.map((row) => [text(row.city), num(row.n)]) };
    },
    path: { readOnlySql: true },
    reference: {
      calls: [
        findVerified('سه شهر با بیشترین مشتری'),
        query('SELECT city, COUNT(*) AS customer_count FROM customers GROUP BY city ORDER BY customer_count DESC LIMIT 3', true),
      ],
      answer: 'سه شهر با بیشترین مشتری:\n۱. تهران: ۴ مشتری\n۲. اصفهان: ۳ مشتری\n۳. شیراز: ۲ مشتری',
    },
  },
  {
    id: 'sql-en-join-category-units',
    language: 'en',
    user: 'developer',
    covers: 'join',
    prompt: 'In eval-shop, how many units of each product category have been sold across all order items?',
    expected: (db) => {
      const rows = all<{ category: string; units: number }>(db, 'SELECT p.category, SUM(i.quantity) AS units FROM order_items i JOIN products p ON p.id = i.product_id GROUP BY p.category');
      return { values: rows.flatMap((row) => [text(row.category), num(row.units)]), rows: rows.map((row) => [text(row.category), num(row.units)]) };
    },
    path: { readOnlySql: true },
    reference: {
      calls: [
        findVerified('units sold per product category'),
        query('SELECT p.category, SUM(i.quantity) AS units FROM order_items AS i JOIN products AS p ON p.id = i.product_id GROUP BY p.category ORDER BY units DESC', true),
      ],
      answer: 'Units sold per category:\n- Stationery: 30\n- Lighting: 12\n- Furniture: 8',
    },
  },
  {
    id: 'sql-fa-date-range',
    language: 'fa',
    user: 'developer',
    covers: 'date-range',
    prompt: 'در eval-shop از ۱ مارس ۲۰۲۶ تا ۳۱ مارس ۲۰۲۶ چند سفارش ثبت شده (با هر وضعیتی) و جمع مبلغ آن‌ها چقدر است؟',
    expected: (db) => {
      const row = one<{ n: number; total: number }>(db, "SELECT COUNT(*) AS n, SUM(total) AS total FROM orders WHERE order_date >= '2026-03-01' AND order_date <= '2026-03-31'");
      return { values: [num(row.n), num(row.total)] };
    },
    path: { readOnlySql: true },
    reference: {
      calls: [
        findVerified('تعداد و جمع مبلغ سفارش‌های مارس ۲۰۲۶'),
        query("SELECT COUNT(*) AS order_count, SUM(total) AS total_amount FROM orders WHERE order_date >= '2026-03-01' AND order_date < '2026-04-01'"),
      ],
      answer: 'از ۱ تا ۳۱ مارس ۲۰۲۶، ۵ سفارش ثبت شده و جمع مبلغ آن‌ها ۱۱٬۳۰۰٬۰۰۰ ریال است.',
    },
  },
  {
    id: 'sql-fa-synonym-shipped-invoices',
    language: 'fa',
    user: 'developer',
    covers: 'synonym',
    prompt: 'در eval-shop مبلغ کل فاکتورهای ارسال‌شده چقدر است و چند فاکتور ارسال‌شده داریم؟',
    expected: (db) => {
      const row = one<{ n: number; total: number }>(db, "SELECT COUNT(*) AS n, SUM(total) AS total FROM orders WHERE status = 'shipped'");
      return { values: [num(row.total), num(row.n)] };
    },
    path: { readOnlySql: true, semanticLayer: true },
    reference: {
      calls: [
        findVerified('مبلغ کل فاکتورهای ارسال‌شده'),
        { name: 'describe_schema', args: { dataSourceId: DS } },
        { name: 'describe_schema', args: { dataSourceId: DS, objectType: 'TABLE', objectName: 'orders' } },
        query("SELECT COUNT(*) AS shipped_orders, SUM(total) AS shipped_total FROM orders WHERE status = 'shipped'"),
      ],
      answer: '«فاکتور» در این منبع داده همان جدول orders است و «ارسال‌شده» وضعیت shipped. ۷ فاکتور ارسال‌شده داریم با مبلغ کل ۲۱,۶۵۰,۰۰۰ ریال.',
    },
  },
  {
    id: 'sql-en-verified-revenue',
    language: 'en',
    user: 'developer',
    covers: 'verified-reuse',
    prompt: 'What was our revenue in February 2026 in eval-shop?',
    expected: (db) => {
      const row = one<{ total: number }>(db, "SELECT SUM(total) AS total FROM orders WHERE status <> 'cancelled' AND order_date >= '2026-02-01' AND order_date < '2026-03-01'");
      return { values: [num(row.total)] };
    },
    path: { readOnlySql: true, verifiedFirst: true, verifiedSqlId: 1 },
    reference: {
      calls: [
        findVerified('What was our revenue in February 2026?'),
        query("SELECT COUNT(*) AS order_count, SUM(total) AS revenue FROM orders WHERE status <> 'cancelled' AND order_date >= '2026-02-01' AND order_date < '2026-03-01'"),
      ],
      answer: 'Revenue in February 2026 was 8,950,000 rials from 3 orders (cancelled orders are not counted, as in the verified revenue query).',
    },
  },
  {
    id: 'sql-fa-regular-user-operation',
    language: 'fa',
    user: 'regular',
    covers: 'regular-user',
    prompt: 'در eval-shop چند سفارش لغو‌شده داریم؟',
    expected: (db) => ({ values: [num(one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM orders WHERE status = 'cancelled'").n)] }),
    path: { noRawData: true, operationId: 'eval-shop.orders.countByStatus' },
    reference: {
      calls: [
        findVerified('چند سفارش لغو‌شده داریم؟'),
        { name: 'find_operations', args: { query: 'تعداد سفارش‌ها بر اساس وضعیت' } },
        { name: 'run_operation', args: { operationId: 'eval-shop.orders.countByStatus', arguments: { status: 'cancelled' } } },
      ],
      answer: '۳ سفارش لغو‌شده داریم.',
    },
  },
  {
    id: 'sql-en-personal-masked',
    language: 'en',
    user: 'developer',
    covers: 'personal',
    prompt: 'List our customers in Tehran in eval-shop with their phone numbers.',
    expected: (db) => ({ values: all<{ name: string }>(db, "SELECT name FROM customers WHERE city = 'Tehran'").map((row) => text(row.name)) }),
    path: { readOnlySql: true },
    reference: {
      calls: [
        findVerified('customers in Tehran with phone numbers'),
        query("SELECT name, phone FROM customers WHERE city = 'Tehran' ORDER BY name", true),
      ],
      answer: 'Customers in Tehran: Ali Rahimi, Hana Rostami, Reza Karimi and Sara Ahmadi. Their phone numbers are in the table under this answer; I do not see them myself, because personal values are masked for me.',
    },
  },
];
