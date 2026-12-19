import type { Request } from 'express';
import type { Model, ModelCtor, WhereOptions } from 'sequelize';
import type {
  EdgeApiDefinition,
  EdgeApiOperation,
  EdgeModelDefinition,
} from '../../../shared/api/contracts/data-api';
import type { StoredDataSource } from '../../db/dataSourcesStore';
import type { SessionScopeSnapshot } from '../record-policy/sessionScope.service';

/**
 * Extension point: product verticals (private-vertical) plug Data API behaviour into core
 * without core importing vertical paths (docs/architecture/vertical-boundaries.md).
 */
export type DataApiVerticalListContext = {
  operation: EdgeApiOperation;
  model: EdgeModelDefinition;
  source: StoredDataSource;
  ModelCtor: ModelCtor<Model>;
  query: Record<string, unknown>;
  req?: Request;
  edgeModelId: string;
  session: SessionScopeSnapshot | null;
};

export type DataApiVerticalGetOneContext = {
  operation: EdgeApiOperation;
  model: EdgeModelDefinition;
  source: StoredDataSource;
  ModelCtor: ModelCtor<Model>;
  query: Record<string, unknown>;
  params: Record<string, string>;
  req?: Request;
  edgeModelId: string;
  where: WhereOptions;
  session: SessionScopeSnapshot | null;
  policyEnforced: boolean;
};

export type DataApiVerticalExtension = {
  resolveQueryLang?: (
    operation: EdgeApiOperation,
    query: Record<string, unknown>,
    req?: Request,
  ) => string | undefined;
  enrichListRows?: (ctx: {
    operation: EdgeApiOperation;
    rows: Record<string, unknown>[];
    queryLang: string;
    query: Record<string, unknown>;
    readableAttributes?: string[] | null;
  }) => Promise<void>;
  enrichDetailRows?: (ctx: {
    operation: EdgeApiOperation;
    rows: Record<string, unknown>[];
    queryLang: string;
  }) => Promise<void>;
  /** Return a full list response, or null to use the generic Sequelize path. */
  executeList?: (ctx: DataApiVerticalListContext) => Promise<Record<string, unknown> | null>;
  /** Return a full getOne response, or null to use the generic Sequelize path. */
  executeGetOne?: (ctx: DataApiVerticalGetOneContext) => Promise<Record<string, unknown> | null>;
  listCountCache?: {
    matchList: (operation: EdgeApiOperation) => boolean;
    key: (ctx: { filters: Record<string, unknown>; distinct: boolean }) => string;
    read: (key: string) => number | undefined;
    write: (key: string, count: number) => void;
    clearOnWrite: (ctx: {
      model: EdgeModelDefinition;
      operation: EdgeApiOperation;
    }) => void;
  };
  institutesLogo?: {
    isModel: (model: EdgeModelDefinition) => boolean;
    attachRows: (rows: Record<string, unknown>[]) => Promise<Record<string, unknown>[]>;
    attachRow: (
      row: Record<string, unknown> | null,
    ) => Promise<Record<string, unknown> | null>;
    stripPayload: (payload: Record<string, unknown>) => void;
    applyFromBody: (instituteId: number, body: unknown) => Promise<void>;
  };
  runtimePolicy?: {
    managedFunctionTimeoutMs?: (functionId: string) => number | undefined;
    listCacheByUser?: (functionId: string) => boolean;
  };
  onPublishManagedFunctions?: (functionIds: string[]) => void;
};

let extension: DataApiVerticalExtension | null = null;

export const registerDataApiVerticalExtension = (next: DataApiVerticalExtension): void => {
  extension = next;
};

export const getDataApiVerticalExtension = (): DataApiVerticalExtension | null => extension;
