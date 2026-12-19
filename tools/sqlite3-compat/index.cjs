/**
 * Drop-in `sqlite3` module for Sequelize's sqlite dialect.
 * Sequelize calls `new Database(storage, mode, callback)` and then
 * `run` / `all` / `serialize` / `close` with node-sqlite3's callback style.
 * The callback's `this` must be a Statement (`constructor.name === "Statement"`)
 * exposing `lastID` and `changes`.
 */
'use strict';

const BetterSqlite = require('better-sqlite3');

const OPEN_READONLY = 0x00000001;
const OPEN_READWRITE = 0x00000002;
const OPEN_CREATE = 0x00000004;

class Statement {
  constructor() {
    this.lastID = 0;
    this.changes = 0;
  }
}

const normalizeValue = (value) => {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  return value;
};

const normalizeParams = (params) => {
  if (params == null) return [];
  if (Array.isArray(params)) return params.map(normalizeValue);
  if (typeof params === 'object') {
    // Sequelize binds `$1` as { $1: value }; better-sqlite3 wants the name without its prefix.
    const named = {};
    for (const key of Object.keys(params)) {
      named[key.replace(/^[$:@]/, '')] = normalizeValue(params[key]);
    }
    return named;
  }
  return [normalizeValue(params)];
};

const splitCall = (paramsOrCallback, maybeCallback) => {
  if (typeof paramsOrCallback === 'function') {
    return { params: [], callback: paramsOrCallback };
  }
  return {
    params: paramsOrCallback,
    callback: typeof maybeCallback === 'function' ? maybeCallback : undefined,
  };
};

class Database {
  constructor(storage, mode, callback) {
    this.filename = storage;
    this.open = false;
    this.db = null;
    this.queue = Promise.resolve();

    const open = () => {
      try {
        const flags = Number(mode) || (OPEN_READWRITE | OPEN_CREATE);
        const readonly = (flags & OPEN_READONLY) !== 0 && (flags & OPEN_READWRITE) === 0;
        const fileMustExist = storage !== ':memory:' && (flags & OPEN_CREATE) === 0;
        this.db = new BetterSqlite(storage, { readonly, fileMustExist });
        this.open = true;
        if (typeof callback === 'function') callback(null);
      } catch (error) {
        if (typeof callback === 'function') callback(error);
        else throw error;
      }
    };

    if (typeof callback === 'function') queueMicrotask(open);
    else open();
  }

  serialize(fn) {
    if (typeof fn === 'function') fn();
  }

  parallelize(fn) {
    this.serialize(fn);
  }

  run(sql, paramsOrCallback, maybeCallback) {
    const { params, callback } = splitCall(paramsOrCallback, maybeCallback);
    this.#enqueue('run', sql, params, callback);
    return this;
  }

  all(sql, paramsOrCallback, maybeCallback) {
    const { params, callback } = splitCall(paramsOrCallback, maybeCallback);
    this.#enqueue('all', sql, params, callback);
    return this;
  }

  get(sql, paramsOrCallback, maybeCallback) {
    const { params, callback } = splitCall(paramsOrCallback, maybeCallback);
    this.#enqueue('get', sql, params, callback);
    return this;
  }

  exec(sql, callback) {
    this.#enqueue('exec', sql, [], typeof callback === 'function' ? callback : undefined);
    return this;
  }

  close(callback) {
    const finish = () => {
      try {
        if (this.db && this.db.open) this.db.close();
        this.db = null;
        this.open = false;
        if (typeof callback === 'function') callback(null);
      } catch (error) {
        if (typeof callback === 'function') callback(error);
      }
    };
    this.queue = this.queue.then(finish, finish);
    return this;
  }

  #enqueue(method, sql, params, callback) {
    this.queue = this.queue.then(() => {
      const statement = new Statement();
      try {
        if (!this.db || !this.db.open) {
          const error = new Error('SQLITE_MISUSE: database is closed');
          error.code = 'SQLITE_MISUSE';
          throw error;
        }
        const bound = normalizeParams(params);
        if (method === 'exec') {
          this.db.exec(String(sql));
          if (callback) callback.call(statement, null);
          return;
        }
        let prepared;
        try {
          prepared = this.db.prepare(String(sql));
        } catch (error) {
          if (method === 'run') {
            this.db.exec(String(sql));
            if (callback) callback.call(statement, null);
            return;
          }
          throw error;
        }
        // Sequelize sends DDL (CREATE TABLE, CREATE INDEX) through all(); better-sqlite3 only
        // lets a statement that returns rows use all/get, so run the others and return no rows.
        const effectiveMethod = method !== 'run' && prepared.reader === false ? 'run' : method;
        const infoOrRows = Array.isArray(bound)
          ? prepared[effectiveMethod](...bound)
          : prepared[effectiveMethod](bound);
        if (effectiveMethod !== method) {
          if (callback) callback.call(statement, null, method === 'get' ? undefined : []);
          return;
        }
        if (method === 'run') {
          statement.lastID = Number(infoOrRows.lastInsertRowid || 0);
          statement.changes = Number(infoOrRows.changes || 0);
          if (callback) callback.call(statement, null);
          return;
        }
        if (method === 'get') {
          if (callback) callback.call(statement, null, infoOrRows);
          return;
        }
        if (callback) callback.call(statement, null, infoOrRows);
      } catch (error) {
        if (callback) callback.call(statement, error);
        else throw error;
      }
    });
  }
}

const sqlite3 = {
  OPEN_READONLY,
  OPEN_READWRITE,
  OPEN_CREATE,
  Database,
  Statement,
  verbose() {
    return sqlite3;
  },
};

module.exports = sqlite3;
