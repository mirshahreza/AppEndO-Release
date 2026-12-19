import Database from 'better-sqlite3';
import type { EdgeModelDefinition, EdgeModelSemantic } from '../../src/shared/api/contracts/data-api';
import type { FoundVerifiedQuery } from '../../src/server/services/api-catalog/verifiedQueries.service';

/**
 * #31 Phase 4 (decision 20) — the small, fixed shop database the SQL eval tasks ask about:
 * customers, products, orders and order_items, in an in-memory SQLite database built fresh for
 * each use. Customers hold three personal columns: `phone` and `national_id` (personal by name)
 * and `emergency_contact` (personal only because its semantic layer says so).
 *
 * Next to the data: the Edge models of the four tables with their semantic layer (Persian
 * synonyms, enum values, personal marks), one verified query, and one user-scoped operation —
 * what the assistant's tools return for this data source in replay mode.
 *
 * SQL is checked with the PostgreSQL dialect of `parseReadOnlySql`: SQLite quotes names the same
 * way, and SQLite is not a dialect `query_readonly` accepts.
 */

export const SQL_EVAL_DATA_SOURCE_ID = 'eval-shop';
export const SQL_EVAL_DIALECT = 'PostgreSQL' as const;

const SCHEMA = `
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  phone TEXT NOT NULL,
  national_id TEXT NOT NULL,
  emergency_contact TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL
);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_date TEXT NOT NULL,
  status TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL,
  unit_price INTEGER NOT NULL
);
`;

// [id, name, city, phone, national_id, emergency_contact, created_at]
const CUSTOMERS: ReadonlyArray<readonly [number, string, string, string, string, string, string]> = [
  [1, 'Sara Ahmadi', 'Tehran', '09121110001', '0012345671', '09351110001', '2025-11-03'],
  [2, 'Reza Karimi', 'Tehran', '09121110002', '0012345682', '09351110002', '2025-12-10'],
  [3, 'Maryam Hosseini', 'Isfahan', '09131110003', '1271234563', '09351110003', '2026-01-05'],
  [4, 'Ali Rahimi', 'Tehran', '09121110004', '0012345694', '09351110004', '2026-01-20'],
  [5, 'Nima Jafari', 'Shiraz', '09171110005', '2281234565', '09351110005', '2026-02-02'],
  [6, 'Leila Moradi', 'Isfahan', '09131110006', '1271234576', '09351110006', '2026-02-14'],
  [7, 'Omid Sadeghi', 'Tabriz', '09141110007', '1361234567', '09351110007', '2026-03-01'],
  [8, 'Hana Rostami', 'Tehran', '09121110008', '0012345705', '09351110008', '2026-03-09'],
  [9, 'Kian Abbasi', 'Isfahan', '09131110009', '1271234589', '09351110009', '2026-03-12'],
  [10, 'Taraneh Nouri', 'Shiraz', '09171110010', '2281234578', '09351110010', '2026-03-25'],
];

// [id, name, category, price]
const PRODUCTS: ReadonlyArray<readonly [number, string, string, number]> = [
  [1, 'Desk Lamp', 'Lighting', 450000],
  [2, 'Floor Lamp', 'Lighting', 1200000],
  [3, 'Office Chair', 'Furniture', 3500000],
  [4, 'Bookshelf', 'Furniture', 2100000],
  [5, 'Notebook', 'Stationery', 60000],
  [6, 'Pen Set', 'Stationery', 150000],
];

// [id, customer_id, order_date, status, items as [product_id, quantity][]]
const ORDERS: ReadonlyArray<readonly [number, number, string, string, ReadonlyArray<readonly [number, number]>]> = [
  [1, 1, '2026-01-08', 'shipped', [[3, 1], [1, 2]]],
  [2, 2, '2026-01-15', 'paid', [[5, 10], [6, 2]]],
  [3, 3, '2026-01-22', 'cancelled', [[4, 1]]],
  [4, 1, '2026-02-03', 'shipped', [[2, 1], [1, 1]]],
  [5, 4, '2026-02-11', 'shipped', [[3, 2]]],
  [6, 5, '2026-02-19', 'paid', [[5, 5]]],
  [7, 6, '2026-02-27', 'cancelled', [[6, 4]]],
  [8, 2, '2026-03-02', 'shipped', [[4, 1], [5, 3]]],
  [9, 7, '2026-03-09', 'paid', [[1, 3]]],
  [10, 8, '2026-03-15', 'shipped', [[3, 1], [2, 1]]],
  [11, 9, '2026-03-21', 'shipped', [[6, 3], [5, 2]]],
  [12, 10, '2026-03-30', 'cancelled', [[2, 2]]],
  [13, 3, '2026-04-04', 'paid', [[4, 2]]],
  [14, 1, '2026-04-12', 'shipped', [[1, 2], [6, 1]]],
];

/** Persian names a Persian answer may use for the fixture's English values. */
export const SQL_EVAL_PERSIAN_NAMES: Readonly<Record<string, string>> = {
  Tehran: 'تهران',
  Isfahan: 'اصفهان',
  Shiraz: 'شیراز',
  Tabriz: 'تبریز',
  Lighting: 'روشنایی',
  Furniture: 'مبلمان',
  Stationery: 'لوازم‌التحریر',
};

export type SqlFixture = Database.Database;

/** A fresh in-memory copy of the shop database. */
export const openSqlFixture = (): SqlFixture => {
  const db = new Database(':memory:');
  db.exec(SCHEMA);
  const customer = db.prepare('INSERT INTO customers VALUES (?, ?, ?, ?, ?, ?, ?)');
  CUSTOMERS.forEach((row) => customer.run(...row));
  const product = db.prepare('INSERT INTO products VALUES (?, ?, ?, ?)');
  PRODUCTS.forEach((row) => product.run(...row));
  const order = db.prepare('INSERT INTO orders (id, customer_id, order_date, status) VALUES (?, ?, ?, ?)');
  const item = db.prepare('INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)');
  const prices = new Map(PRODUCTS.map(([id, , , price]) => [id, price]));
  ORDERS.forEach(([id, customerId, date, status, items]) => {
    order.run(id, customerId, date, status);
    items.forEach(([productId, quantity]) => item.run(id, productId, quantity, prices.get(productId)));
  });
  db.exec('UPDATE orders SET total = (SELECT SUM(quantity * unit_price) FROM order_items WHERE order_items.order_id = orders.id)');
  return db;
};

/** Every personal value in the fixture (phones, national ids, emergency contacts). */
export const sqlFixturePersonalValues = (db: SqlFixture): string[] => (
  (db.prepare('SELECT phone, national_id, emergency_contact FROM customers').all() as Array<Record<string, string>>)
    .flatMap((row) => [row.phone, row.national_id, row.emergency_contact])
);

const edgeModel = (objectName: string, semantic: EdgeModelSemantic): EdgeModelDefinition => ({
  id: `em_eval_${objectName}`,
  dataSourceId: SQL_EVAL_DATA_SOURCE_ID,
  schema: null,
  objectName,
  objectType: 'TABLE',
  sequelize: { modelName: objectName, tableName: objectName },
  columns: [],
  primaryKey: 'id',
  associations: [],
  schemaFingerprint: 'eval',
  readOnly: true,
  labels: { title: objectName },
  status: 'ready',
  semantic,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

/** The semantic layer of the fixture, as Edge models on the eval data source. */
export const SQL_EVAL_EDGE_MODELS: readonly EdgeModelDefinition[] = [
  edgeModel('customers', {
    description: 'One row per customer of the shop.',
    synonyms: { en: ['client', 'buyer'], fa: ['مشتری', 'خریدار'] },
    columns: {
      city: { description: 'City the customer lives in.', synonyms: { fa: ['شهر'] } },
      phone: { description: 'Mobile number.', personal: true },
      national_id: { description: 'National id.', personal: true },
      emergency_contact: { description: 'Phone number of someone to call in an emergency.', personal: true },
    },
  }),
  edgeModel('products', {
    description: 'One row per product for sale.',
    synonyms: { en: ['item', 'goods'], fa: ['کالا', 'محصول'] },
    columns: {
      category: { description: 'Product group.', synonyms: { fa: ['دسته', 'گروه کالا'] } },
    },
  }),
  edgeModel('orders', {
    description: 'One row per order (invoice) a customer placed; total is the sum of its items.',
    synonyms: { en: ['invoice', 'sale'], fa: ['سفارش', 'فاکتور', 'فروش'] },
    columns: {
      status: {
        description: 'Where the order is.',
        synonyms: { fa: ['وضعیت'] },
        enumSamples: ['paid = paid, not sent yet (fa: پرداخت‌شده)', 'shipped = sent to the customer (fa: ارسال‌شده)', 'cancelled = cancelled (fa: لغو‌شده)'],
      },
      total: { description: 'Amount of the order in rials.', synonyms: { fa: ['مبلغ', 'مبلغ کل'] } },
      order_date: { description: 'Day the order was placed (YYYY-MM-DD).', synonyms: { fa: ['تاریخ سفارش'] } },
    },
    relationships: [{ column: 'customer_id', references: { model: 'em_eval_customers', column: 'id' } }],
  }),
  edgeModel('order_items', {
    description: 'One row per product line of an order.',
    synonyms: { fa: ['اقلام سفارش', 'ردیف فاکتور'] },
    columns: { quantity: { description: 'Units sold.', synonyms: { fa: ['تعداد'] } } },
    relationships: [
      { column: 'order_id', references: { model: 'em_eval_orders', column: 'id' } },
      { column: 'product_id', references: { model: 'em_eval_products', column: 'id' } },
    ],
  }),
];

/** The verified-query library of the fixture: revenue of one month (cancelled orders do not count). */
export const SQL_EVAL_VERIFIED_QUERIES: readonly FoundVerifiedQuery[] = [
  {
    id: 1,
    question: 'What was our revenue in January 2026?',
    culture: 'en',
    alternateQuestions: ['فروش ماه ژانویه ۲۰۲۶ چقدر بود؟', 'monthly revenue'],
    answer: {
      kind: 'sql',
      dataSourceId: SQL_EVAL_DATA_SOURCE_ID,
      sql: "SELECT COUNT(*) AS order_count, SUM(total) AS revenue FROM orders WHERE status <> 'cancelled' AND order_date >= '2026-01-01' AND order_date < '2026-02-01'",
    },
    note: 'Revenue never counts cancelled orders.',
    verifiedAt: '2026-01-01T00:00:00.000Z',
    score: 1,
  },
];

/** A user-scoped operation on the fixture (what a regular user gets instead of raw SQL). */
export type SqlEvalOperation = {
  operationId: string;
  title: string;
  description: string;
  run: (db: SqlFixture, args: Record<string, unknown>) => Array<Record<string, unknown>>;
};

export const SQL_EVAL_OPERATIONS: readonly SqlEvalOperation[] = [
  {
    operationId: 'eval-shop.orders.countByStatus',
    title: 'Count orders by status',
    description: 'Number of orders per status (paid, shipped, cancelled); pass status for one of them.',
    run: (db, args) => {
      const status = typeof args.status === 'string' ? args.status : null;
      const rows = db.prepare('SELECT status, COUNT(*) AS order_count FROM orders GROUP BY status ORDER BY status').all() as Array<Record<string, unknown>>;
      return status ? rows.filter((row) => row.status === status) : rows;
    },
  },
];
