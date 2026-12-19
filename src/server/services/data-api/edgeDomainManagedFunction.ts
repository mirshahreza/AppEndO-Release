/**
 * Edge domain-action runner for managed functions.
 *
 * Used when metadataJson.origin === 'edge-domain-action'.
 * Runs developer-authored TypeScript inside the isolate engine (`core/api/isolate`, QuickJS in
 * WebAssembly on the worker pool) with `resolvePublishedEdgeModel` (Sequelize) — not SANDBOX
 * db.query. The Sequelize objects stay on the host: code inside the isolate gets proxies whose
 * methods are host calls on handles (models, instances, transactions), and data crosses as JSON.
 *
 * Package Phase 2 domain logic (CRM merge / change-stage / …) uses this path.
 */

import type { Request, Response } from 'express';
import { Model, Op, QueryTypes, type ModelStatic, type Sequelize, type Transaction } from 'sequelize';
import { runInIsolate, type IsolateHostCapability } from '../../../core/api/isolate/isolatePool';
import { clampMemoryLimitMb } from '../../../shared/server-functions/runtimeConfig';
import { transpileSandboxSource } from '../package-runtime/sandboxTranspile';
import type { ManagedFunctionExecutionRecord } from '../server-function.service';
import {
  configureDataApiPublishedRuntime,
  resolvePublishedEdgeModel,
} from './dataApiPublishedRuntime';
import type { StoredDataSource } from '../../db/dataSourcesStore';

const asRecord = (value: unknown): Record<string, unknown> | null => (
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
);

export const isEdgeDomainActionManagedFunction = (
  record: ManagedFunctionExecutionRecord,
): boolean => {
  const raw = record.metadataJson ?? record.metadata_json;
  const meta = typeof raw === 'string'
    ? (() => {
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        return null;
      }
    })()
    : raw;
  const recordMeta = asRecord(meta);
  return recordMeta?.origin === 'edge-domain-action';
};

type RunOptions = {
  getDataSources: () => StoredDataSource[];
};

const DEFAULT_EDGE_DOMAIN_TIMEOUT_MS = 30_000;

const MODEL_METHODS = [
  'findAll',
  'findOne',
  'findByPk',
  'findAndCountAll',
  'findOrCreate',
  'count',
  'create',
  'bulkCreate',
  'update',
  'destroy',
  'upsert',
  'max',
  'min',
  'sum',
  'increment',
  'decrement',
] as const;

const INSTANCE_METHODS = ['save', 'update', 'destroy', 'reload', 'increment', 'decrement'] as const;

/** Plain JavaScript run inside the isolate before the action code. */
const EDGE_DOMAIN_PRELUDE = String.raw`
(() => {
  const isolate = globalThis.__isolate;
  delete globalThis.__isolate;
  const data = isolate.data;

  let responseStatusCode = 200;
  let responseCaptured = false;
  let responseContentType = 'json';
  let responseBody;
  const res = {
    json: (body) => {
      responseCaptured = true;
      responseContentType = 'json';
      responseBody = body;
      return body;
    },
    status: (statusCode) => {
      responseStatusCode = Number(statusCode) || 200;
      return res;
    },
    send: (body) => {
      responseCaptured = true;
      responseContentType = 'send';
      responseBody = body;
      return body;
    },
    get headersSent() {
      return responseCaptured;
    },
  };

  const copy = (value) => (value === undefined ? undefined : isolate.decode(isolate.encode(value)));

  const makeInstance = (ref) => {
    let values = ref.values || {};
    let changes = {};
    const callInstance = async (method, args) => {
      const reply = await isolate.call('edge.instance', { instance: ref.$edgeInstance, method, args, changes });
      if (reply && reply.values) values = reply.values;
      changes = {};
    };
    let proxy;
    const target = {
      get: (key) => (typeof key === 'string' ? values[key] : copy(values)),
      set: (key, value) => {
        if (key && typeof key === 'object') {
          Object.assign(values, key);
          Object.assign(changes, key);
        } else {
          values[key] = value;
          changes[key] = value;
        }
        return proxy;
      },
      save: async (options) => { await callInstance('save', [options]); return proxy; },
      update: async (patch, options) => { await callInstance('update', [patch, options]); return proxy; },
      reload: async (options) => { await callInstance('reload', [options]); return proxy; },
      increment: async (fields, options) => { await callInstance('increment', [fields, options]); return proxy; },
      decrement: async (fields, options) => { await callInstance('decrement', [fields, options]); return proxy; },
      destroy: async (options) => { await callInstance('destroy', [options]); },
      toJSON: () => copy(values),
    };
    proxy = new Proxy(target, {
      get: (_target, key) => {
        if (key === 'dataValues') return values;
        if (Object.prototype.hasOwnProperty.call(target, key)) return target[key];
        return typeof key === 'string' ? values[key] : undefined;
      },
      set: (_target, key, value) => {
        values[key] = value;
        changes[key] = value;
        return true;
      },
    });
    return proxy;
  };

  const wrap = (value) => {
    if (Array.isArray(value)) return value.map(wrap);
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if (typeof value.$edgeInstance === 'number') return makeInstance(value);
      const out = {};
      for (const key of Object.keys(value)) out[key] = wrap(value[key]);
      return out;
    }
    return value;
  };

  const makeModel = (modelHandle, name) => {
    const proxy = { name, toJSON: () => ({ $edgeModel: modelHandle }) };
    for (const method of data.modelMethods) {
      proxy[method] = async (...args) => wrap(await isolate.call('edge.model', { model: modelHandle, method, args }));
    }
    return proxy;
  };

  const makeTransaction = (transactionHandle) => ({
    LOCK: data.transactionLock,
    commit: () => isolate.call('edge.transaction.end', { transaction: transactionHandle, action: 'commit' }),
    rollback: () => isolate.call('edge.transaction.end', { transaction: transactionHandle, action: 'rollback' }),
    toJSON: () => ({ $edgeTransaction: transactionHandle }),
  });

  const sequelizeProxies = Object.create(null);
  const makeSequelize = (sequelizeHandle, dialect) => {
    if (sequelizeProxies[sequelizeHandle]) return sequelizeProxies[sequelizeHandle];
    const proxy = {
      getDialect: () => dialect,
      query: async (sql, options) => wrap(await isolate.call('edge.sequelize.query', { sequelize: sequelizeHandle, sql, options })),
      transaction: async (optionsOrCallback, maybeCallback) => {
        const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback;
        const options = typeof optionsOrCallback === 'function' ? undefined : optionsOrCallback;
        const transactionHandle = await isolate.call('edge.transaction.begin', { sequelize: sequelizeHandle, options });
        const transaction = makeTransaction(transactionHandle);
        if (typeof callback !== 'function') return transaction;
        let result;
        try {
          result = await callback(transaction);
        } catch (error) {
          await transaction.rollback().catch(() => undefined);
          throw error;
        }
        await transaction.commit();
        return result;
      },
      toJSON: () => ({ $edgeSequelize: sequelizeHandle }),
    };
    sequelizeProxies[sequelizeHandle] = proxy;
    return proxy;
  };

  const resolvePublishedEdgeModel = async (edgeModelId) => {
    const resolved = await isolate.call('edge.resolveModel', { edgeModelId });
    return {
      Model: makeModel(resolved.model, resolved.name),
      model: resolved.definition,
      source: resolved.source,
      sequelize: makeSequelize(resolved.sequelize, resolved.dialect),
    };
  };

  const Op = {};
  for (const name of data.opNames) Op[name] = '$op:' + name;

  const formatArg = (value) => {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.stack ? value.name + ': ' + value.message + '\n' + value.stack : String(value);
    if (value === undefined) return 'undefined';
    try { return JSON.stringify(value); } catch { return String(value); }
  };
  const format = (args) => args.map(formatArg).join(' ');
  const console = {
    log: (...args) => isolate.log('log', '[Edge Domain Action] ' + format(args)),
    error: (...args) => isolate.log('error', '[Edge Domain Action] ' + format(args)),
  };

  const module = { exports: {} };
  Object.assign(globalThis, {
    req: data.req,
    res,
    params: data.params,
    console,
    resolvePublishedEdgeModel,
    Op,
    QueryTypes: data.queryTypes,
    module,
    exports: module.exports,
  });
  Object.defineProperty(globalThis, '__isolateOutput', {
    value: () => isolate.encode({ responseStatusCode, responseCaptured, responseContentType, responseBody }),
  });
})();
`;

/**
 * Host side of the Sequelize proxies: one handle table per run. Handles never leave the run, and
 * transactions still open when the run ends are rolled back.
 */
const createEdgeDomainHost = () => {
  let nextHandle = 1;
  const models = new Map<number, ModelStatic<Model>>();
  const modelHandles = new Map<ModelStatic<Model>, number>();
  const sequelizes = new Map<number, Sequelize>();
  const sequelizeHandles = new Map<Sequelize, number>();
  const instances = new Map<number, Model>();
  const transactions = new Map<number, Transaction>();

  const handleFor = <T>(value: T, byValue: Map<T, number>, byHandle: Map<number, T>): number => {
    const existing = byValue.get(value);
    if (existing) return existing;
    const handle = nextHandle++;
    byValue.set(value, handle);
    byHandle.set(handle, value);
    return handle;
  };

  const lookup = <T>(table: Map<number, T>, handle: unknown, kind: string): T => {
    const value = typeof handle === 'number' ? table.get(handle) : undefined;
    if (!value) throw new Error(`Unknown ${kind} handle.`);
    return value;
  };

  const opByName = Op as unknown as Record<string, symbol>;

  /** Turns isolate-side markers back into live Sequelize values. */
  const revive = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(revive);
    if (value instanceof Date || value === null || typeof value !== 'object') return value;
    const record = value as Record<string, unknown>;
    if ('$edgeModel' in record) return lookup(models, record.$edgeModel, 'model');
    if ('$edgeTransaction' in record) return lookup(transactions, record.$edgeTransaction, 'transaction');
    if ('$edgeSequelize' in record) return lookup(sequelizes, record.$edgeSequelize, 'sequelize');
    const out: Record<string | symbol, unknown> = {};
    for (const [key, child] of Object.entries(record)) {
      if (key.startsWith('$op:')) {
        const operator = opByName[key.slice(4)];
        if (typeof operator !== 'symbol') throw new Error(`Unknown Sequelize operator "${key.slice(4)}".`);
        out[operator] = revive(child);
      } else {
        out[key] = revive(child);
      }
    }
    return out;
  };

  /** Turns Sequelize results into JSON-safe data with instance markers. */
  const serialize = (value: unknown): unknown => {
    if (value instanceof Model) {
      const handle = nextHandle++;
      instances.set(handle, value);
      return { $edgeInstance: handle, values: value.get({ plain: true }) };
    }
    if (Array.isArray(value)) return value.map(serialize);
    if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(value)) out[key] = serialize(child);
      return out;
    }
    return value;
  };

  const callMethod = async (target: object, method: string, args: unknown[]): Promise<unknown> => {
    const fn = (target as Record<string, unknown>)[method];
    if (typeof fn !== 'function') throw new Error(`Method "${method}" is not available.`);
    return (fn as (...callArgs: unknown[]) => Promise<unknown>).apply(target, args);
  };

  const capabilities: Record<string, IsolateHostCapability> = {
    'edge.resolveModel': async (payload) => {
      const edgeModelId = String(asRecord(payload)?.edgeModelId ?? '');
      const resolved = await resolvePublishedEdgeModel(edgeModelId);
      const ModelClass = resolved.Model as unknown as ModelStatic<Model>;
      return {
        model: handleFor(ModelClass, modelHandles, models),
        name: ModelClass.name,
        definition: resolved.model,
        source: { id: resolved.source.id, name: resolved.source.name, type: resolved.source.type },
        sequelize: handleFor(resolved.sequelize, sequelizeHandles, sequelizes),
        dialect: resolved.sequelize.getDialect(),
      };
    },
    'edge.model': async (payload) => {
      const input = asRecord(payload) ?? {};
      const ModelClass = lookup(models, input.model, 'model');
      const method = String(input.method ?? '');
      if (!(MODEL_METHODS as readonly string[]).includes(method)) {
        throw new Error(`Model method "${method}" is not available to edge domain actions.`);
      }
      const args = Array.isArray(input.args) ? input.args.map(revive) : [];
      return serialize(await callMethod(ModelClass, method, args));
    },
    'edge.instance': async (payload) => {
      const input = asRecord(payload) ?? {};
      const instance = lookup(instances, input.instance, 'instance');
      const method = String(input.method ?? '');
      if (!(INSTANCE_METHODS as readonly string[]).includes(method)) {
        throw new Error(`Instance method "${method}" is not available to edge domain actions.`);
      }
      const changes = asRecord(input.changes);
      if (changes && Object.keys(changes).length > 0) {
        instance.set(revive(changes) as Record<string, unknown>);
      }
      const args = Array.isArray(input.args) ? input.args.map(revive) : [];
      await callMethod(instance, method, args);
      return method === 'destroy' ? {} : { values: instance.get({ plain: true }) };
    },
    'edge.sequelize.query': async (payload) => {
      const input = asRecord(payload) ?? {};
      const sequelize = lookup(sequelizes, input.sequelize, 'sequelize');
      const options = revive(input.options ?? {}) as Record<string, unknown>;
      return serialize(await sequelize.query(String(input.sql ?? ''), options));
    },
    'edge.transaction.begin': async (payload) => {
      const input = asRecord(payload) ?? {};
      const sequelize = lookup(sequelizes, input.sequelize, 'sequelize');
      const options = revive(input.options ?? {}) as Record<string, unknown>;
      const transaction = await sequelize.transaction(options);
      const handle = nextHandle++;
      transactions.set(handle, transaction);
      return handle;
    },
    'edge.transaction.end': async (payload) => {
      const input = asRecord(payload) ?? {};
      const transaction = lookup(transactions, input.transaction, 'transaction');
      transactions.delete(input.transaction as number);
      if (input.action === 'commit') {
        await transaction.commit();
      } else {
        await transaction.rollback();
      }
      return null;
    },
  };

  const rollbackOpenTransactions = async (): Promise<void> => {
    const open = [...transactions.values()];
    transactions.clear();
    await Promise.all(open.map((transaction) => transaction.rollback().catch(() => undefined)));
  };

  return { capabilities, rollbackOpenTransactions };
};

export const runEdgeDomainActionManagedFunction = async (
  req: Request,
  res: Response,
  record: ManagedFunctionExecutionRecord,
  params: Record<string, string>,
  options: RunOptions,
): Promise<void> => {
  configureDataApiPublishedRuntime(options.getDataSources);

  const source = String(record.code || '').trim();
  if (!source) {
    res.status(500).json({
      success: false,
      error: 'Edge domain action source is empty.',
    });
    return;
  }

  const transpiled = await transpileSandboxSource(source, `${record.folder || 'domain'}.${record.name || 'action'}.ts`);
  const executable = transpiled
    .replace(/\s*\(async\s*\(\)\s*=>\s*\{\s*await handler\(\);\s*\}\)\(\);?\s*$/g, '')
    .replace(/\s*void handler\(\);?\s*$/g, '')
    .replace(/\s*await handler\(\);?\s*$/g, '');
  const wrapped = /\bhandler\b/.test(executable)
    ? `(async () => {\n${executable}\n  await handler();\n})()`
    : `(async () => {\n${executable}\n})()`;

  const host = createEdgeDomainHost();
  try {
    const result = await runInIsolate(
      {
        label: 'Edge domain action',
        prelude: EDGE_DOMAIN_PRELUDE,
        code: wrapped,
        filename: `edge-domain:${record.id || 'action'}.js`,
        data: {
          req: {
            body: req.body,
            query: req.query,
            params: { ...req.params, ...params },
            method: req.method,
            headers: req.headers,
            auth: req.auth,
          },
          params,
          opNames: Object.keys(Op),
          queryTypes: { ...QueryTypes },
          transactionLock: { UPDATE: 'UPDATE', SHARE: 'SHARE', KEY_SHARE: 'KEY SHARE', NO_KEY_UPDATE: 'NO KEY UPDATE' },
          modelMethods: MODEL_METHODS,
        },
        timeoutMs: Number(record.timeoutMs || record.timeout_ms) || DEFAULT_EDGE_DOMAIN_TIMEOUT_MS,
        memoryLimitMb: clampMemoryLimitMb(record.memoryLimit ?? record.memory_limit),
      },
      host.capabilities,
    );
    if (res.headersSent) return;
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    const output = asRecord(result.output) ?? {};
    if (output.responseCaptured !== true) {
      res.status(500).json({
        success: false,
        error: 'Edge domain action finished without sending a response.',
      });
      return;
    }
    res.status(Number(output.responseStatusCode) || 200);
    if (output.responseContentType === 'send') {
      res.send(output.responseBody);
    } else {
      res.json(output.responseBody);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: message });
    }
  } finally {
    await host.rollbackOpenTransactions();
  }
};
