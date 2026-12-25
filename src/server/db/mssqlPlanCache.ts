import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Sequelize } from 'sequelize';

const moduleRequire = createRequire(
  pathToFileURL(path.resolve(process.cwd(), 'src/server/db/mssqlPlanCache.ts')).href,
);

const PATCH_FLAG = '__appendoPlanCachePatch';

type RequestInput = (name: string, typeOrValue?: unknown, value?: unknown) => unknown;

const nvarcharType = (value: string): { type: unknown } | null => {
  const mssql = loadMssql();
  if (!mssql) {
    return null;
  }
  const type = value.length > 4000 ? mssql.NVarChar(mssql.MAX) : mssql.NVarChar(4000);
  return { type };
};

const loadMssql = (): {
  Request: { prototype: { input: RequestInput } };
  NVarChar: (length: unknown) => unknown;
  MAX: unknown;
} | null => {
  try {
    return moduleRequire('mssql') as {
      Request: { prototype: { input: RequestInput } };
      NVarChar: (length: unknown) => unknown;
      MAX: unknown;
    };
  } catch {
    return null;
  }
};

/**
 * Tedious types a string parameter as NVARCHAR(actual length). Two calls with
 * different lengths compile two plans. Pin short strings at 4000 and the rest at MAX.
 */
const patchMssqlStringParameterTypes = (): void => {
  const mssql = loadMssql();
  if (!mssql) {
    return;
  }
  const proto = mssql.Request.prototype as { input: RequestInput; [PATCH_FLAG]?: boolean };
  if (proto[PATCH_FLAG]) {
    return;
  }
  const original = proto.input;
  proto.input = function input(name: string, typeOrValue?: unknown, value?: unknown) {
    const hasType = arguments.length >= 3;
    const bound = hasType ? value : typeOrValue;
    if (!hasType && typeof bound === 'string') {
      const pinned = nvarcharType(bound);
      if (pinned) {
        return original.call(this, name, pinned.type, bound);
      }
    }
    return hasType
      ? original.call(this, name, typeOrValue, value)
      : original.call(this, name, typeOrValue);
  };
  proto[PATCH_FLAG] = true;
};

type SequelizeParamType = { type: { name?: string }; typeOptions: Record<string, unknown>; value: unknown };
type SequelizeMssqlQueryPrototype = {
  getSQLTypeFromJsType: (value: unknown, types: unknown) => SequelizeParamType;
  [PATCH_FLAG]?: boolean;
};

/** The same pin for Sequelize, which hands its bind parameters to tedious itself and never goes through `mssql.Request`. */
const patchSequelizeStringParameterTypes = (sequelize: Sequelize): void => {
  const dialect = (sequelize as unknown as { dialect?: { Query?: { prototype: SequelizeMssqlQueryPrototype } } }).dialect;
  const proto = dialect?.Query?.prototype;
  if (!proto?.getSQLTypeFromJsType || proto[PATCH_FLAG]) {
    return;
  }
  const original = proto.getSQLTypeFromJsType;
  proto.getSQLTypeFromJsType = function getSQLTypeFromJsType(value, types) {
    const result = original.call(this, value, types);
    // A longer string keeps no length: tedious then declares it NVARCHAR(MAX).
    const short = value === null || (typeof value === 'string' && value.length <= 4000);
    if (short && result.type.name === 'NVarChar') {
      return { ...result, typeOptions: { ...result.typeOptions, length: 4000 } };
    }
    return result;
  };
  proto[PATCH_FLAG] = true;
};

type OpenJsonRewrite = {
  sql: string;
  replacements: Record<string, unknown>;
  bind: Record<string, unknown>;
};

const IDENT = '[A-Za-z_][A-Za-z0-9_]*';

/**
 * Collapse `IN (:ids)` and `IN (:a, :b, :c)` into one OPENJSON parameter so the
 * statement text does not change with the list length.
 */
export const rewriteInListsToOpenJson = (
  sql: string,
  replacements: Record<string, unknown> | undefined,
): OpenJsonRewrite => {
  const nextReplacements: Record<string, unknown> = { ...(replacements ?? {}) };
  const bind: Record<string, unknown> = {};
  let rewritten = sql;

  const bindJson = (key: string, values: unknown[], numeric: boolean): string => {
    const bindName = `${key}Json`;
    bind[bindName] = JSON.stringify(values);
    delete nextReplacements[key];
    const cast = numeric ? 'BIGINT' : 'NVARCHAR(4000)';
    return `IN (SELECT CAST([value] AS ${cast}) FROM OPENJSON($${bindName}))`;
  };

  rewritten = rewritten.replace(
    new RegExp(`IN\\s*\\(\\s*:(${IDENT})\\s*\\)`, 'gi'),
    (match, key: string) => {
      const value = nextReplacements[key];
      if (!Array.isArray(value)) {
        return match;
      }
      const numeric = value.every((item) => typeof item === 'number' && Number.isFinite(item));
      return bindJson(key, value, numeric);
    },
  );

  rewritten = rewritten.replace(
    new RegExp(`IN\\s*\\((\\s*:${IDENT}(?:\\s*,\\s*:${IDENT})+)\\s*\\)`, 'gi'),
    (match, inner: string) => {
      const names = inner.split(',').map((part) => part.trim().replace(/^:/, ''));
      if (names.some((name) => !(name in nextReplacements) || Array.isArray(nextReplacements[name]))) {
        return match;
      }
      const values = names.map((name) => nextReplacements[name]);
      const numeric = values.every((item) => typeof item === 'number' && Number.isFinite(item));
      const cast = numeric ? 'BIGINT' : 'NVARCHAR(4000)';
      const bindName = `${names[0]}Json`;
      bind[bindName] = JSON.stringify(values);
      for (const name of names) {
        delete nextReplacements[name];
      }
      return `IN (SELECT CAST([value] AS ${cast}) FROM OPENJSON($${bindName}))`;
    },
  );

  return { sql: rewritten, replacements: nextReplacements, bind };
};

/** Sequelize forbids `bind` and `replacements` together — use `$name` bind syntax for leftovers after OPENJSON rewrite. */
const promoteNamedReplacementsToBind = (
  sql: string,
  replacements: Record<string, unknown>,
  bind: Record<string, unknown>,
): { sql: string; bind: Record<string, unknown> } => {
  let nextSql = sql;
  const nextBind = { ...bind };
  for (const [key, value] of Object.entries(replacements)) {
    const pattern = new RegExp(`:${key}\\b`);
    if (!pattern.test(nextSql)) {
      continue;
    }
    nextSql = nextSql.replace(new RegExp(`:${key}\\b`, 'g'), `$${key}`);
    nextBind[key] = value;
  }
  return { sql: nextSql, bind: nextBind };
};

const dropEmptyBindWhenUsingReplacements = <T extends { replacements?: Record<string, unknown>; bind?: Record<string, unknown> }>(
  options: T,
): T => {
  if (
    options.bind
    && Object.keys(options.bind).length === 0
    && options.replacements
    && Object.keys(options.replacements).length > 0
  ) {
    const { bind: _removed, ...rest } = options;
    return rest as T;
  }
  return options;
};

export const installMssqlPlanCacheGuards = (sequelize: Sequelize): void => {
  if (sequelize.getDialect() !== 'mssql') {
    return;
  }
  patchMssqlStringParameterTypes();
  patchSequelizeStringParameterTypes(sequelize);
  const host = sequelize as Sequelize & { [PATCH_FLAG]?: boolean };
  if (host[PATCH_FLAG]) {
    return;
  }
  const original = sequelize.query.bind(sequelize);
  sequelize.query = ((sql: unknown, options?: { replacements?: Record<string, unknown>; bind?: Record<string, unknown> }) => {
    if (typeof sql !== 'string' || !options) {
      return original(sql as never, options as never);
    }
    let nextOptions = dropEmptyBindWhenUsingReplacements({ ...options });
    if (nextOptions.replacements || nextOptions.bind) {
      const rewritten = rewriteInListsToOpenJson(sql, nextOptions.replacements);
      if (rewritten.sql !== sql) {
        const mergedBind = { ...(nextOptions.bind ?? {}), ...rewritten.bind };
        if (Object.keys(mergedBind).length > 0) {
          const promoted = promoteNamedReplacementsToBind(
            rewritten.sql,
            rewritten.replacements,
            mergedBind,
          );
          const { replacements: _replacements, bind: _bind, ...rest } = nextOptions;
          return original(promoted.sql, { ...rest, bind: promoted.bind });
        }
        return original(rewritten.sql, {
          ...nextOptions,
          replacements: rewritten.replacements,
        });
      }
    }
    return original(sql, nextOptions as never);
  }) as Sequelize['query'];
  host[PATCH_FLAG] = true;
};
