import { findModelDataSource } from '../../../db/findModelDataSource';
import { type Model, type ModelCtor, Sequelize } from 'sequelize';
import type { StoredDataSource } from '../../../db/dataSourcesStore';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import { buildSequelizeOptions } from './dialectConfig';
import { defineDynamicModel } from './buildDynamicModel';
import { registerModelAssociations } from './associationRegistry';
import { installMssqlPlanCacheGuards } from '../../../db/mssqlPlanCache';

type EdgeSequelizeFactoryDeps = {
  getDataSources: () => StoredDataSource[];
};

const sequelizeCache = new Map<string, Sequelize>();

type EdgeSequelizeInflight = {
  token: symbol;
  promise: Promise<Sequelize>;
};

const sequelizeInflight = new Map<string, EdgeSequelizeInflight>();

type ModelGraph = { defs: EdgeModelDefinition[]; models: Map<string, ModelCtor<Model>> };

/**
 * Built model graphs per connection. A graph is used again only for the very same definition objects:
 * the store hands out a new object when a model file changes, so an edited model is rebuilt.
 */
const modelGraphs = new WeakMap<Sequelize, Map<string, ModelGraph>>();

export const listOpenEdgeSequelize = (): Sequelize[] => [...sequelizeCache.values()];

export class EdgeSequelizeFactory {
  private readonly getDataSources: () => StoredDataSource[];

  constructor(deps: EdgeSequelizeFactoryDeps) {
    this.getDataSources = deps.getDataSources;
  }

  private resolveDataSource(dataSourceId: string): StoredDataSource {
    const source = findModelDataSource(this.getDataSources(), dataSourceId);
    if (!source) {
      throw new Error(`Data source not found: ${dataSourceId}`);
    }
    return source;
  }

  async getOrCreate(dataSourceId: string): Promise<Sequelize> {
    const cached = sequelizeCache.get(dataSourceId);
    if (cached) {
      return cached;
    }

    const existing = sequelizeInflight.get(dataSourceId);
    if (existing) {
      return existing.promise;
    }

    const token = Symbol(dataSourceId);
    const pending = this.openSequelize(dataSourceId, token);
    sequelizeInflight.set(dataSourceId, { token, promise: pending });
    try {
      return await pending;
    } finally {
      const current = sequelizeInflight.get(dataSourceId);
      if (current?.token === token) {
        sequelizeInflight.delete(dataSourceId);
      }
    }
  }

  private async openSequelize(dataSourceId: string, token: symbol): Promise<Sequelize> {
    const source = this.resolveDataSource(dataSourceId);
    const options = buildSequelizeOptions(source);
    const sequelize = new Sequelize(options);
    installMssqlPlanCacheGuards(sequelize);

    try {
      await sequelize.authenticate();
    } catch (error) {
      await sequelize.close().catch(() => undefined);
      throw error;
    }

    const current = sequelizeInflight.get(dataSourceId);
    if (!current || current.token !== token) {
      await sequelize.close().catch(() => undefined);
      const winner = sequelizeCache.get(dataSourceId);
      if (winner) return winner;
      throw new Error(`Sequelize open for data source ${dataSourceId} was invalidated.`);
    }

    sequelizeCache.set(dataSourceId, sequelize);
    return sequelize;
  }

  invalidate(dataSourceId: string): void {
    sequelizeInflight.delete(dataSourceId);
    const cached = sequelizeCache.get(dataSourceId);
    if (!cached) {
      return;
    }

    sequelizeCache.delete(dataSourceId);
    void cached.close().catch(() => {
      // Ignore close failures during invalidation.
    });
  }

  buildModel(def: EdgeModelDefinition): ModelCtor<Model> {
    const sequelize = sequelizeCache.get(def.dataSourceId);
    if (!sequelize) {
      throw new Error(`Sequelize instance is not initialized for data source: ${def.dataSourceId}`);
    }

    return defineDynamicModel(sequelize, def);
  }

  registerAssociations(
    models: Map<string, ModelCtor<Model>>,
    defs: EdgeModelDefinition[],
  ): void {
    registerModelAssociations(models, defs);
  }

  buildModelGraph(defs: EdgeModelDefinition[]): Map<string, ModelCtor<Model>> {
    const sequelize = sequelizeCache.get(defs[0]?.dataSourceId ?? '');
    const sameConnection = sequelize && defs.every((def) => sequelizeCache.get(def.dataSourceId) === sequelize);
    if (!sameConnection) return this.createModelGraph(defs);

    let graphs = modelGraphs.get(sequelize);
    if (!graphs) {
      graphs = new Map();
      modelGraphs.set(sequelize, graphs);
    }
    const key = defs.map((def) => def.id).join('|');
    const cached = graphs.get(key);
    if (cached && cached.defs.every((def, index) => def === defs[index])) return cached.models;
    const models = this.createModelGraph(defs);
    graphs.set(key, { defs: [...defs], models });
    return models;
  }

  private createModelGraph(defs: EdgeModelDefinition[]): Map<string, ModelCtor<Model>> {
    const models = new Map<string, ModelCtor<Model>>();
    for (const def of defs) {
      models.set(def.id, this.buildModel(def));
    }
    this.registerAssociations(models, defs);
    return models;
  }
}

export const resetEdgeSequelizeFactoryCache = async (): Promise<void> => {
  const instances = [...sequelizeCache.values()];
  sequelizeCache.clear();
  sequelizeInflight.clear();
  await Promise.all(instances.map((instance) => instance.close().catch(() => undefined)));
};
