import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  configureComponentUsageSequelizeForTests,
  ensureComponentUsageTables,
  getComponentUsageSummaryModel,
} from '../../../domain/component-usage/componentUsageSequelizeModels';
import {
  flushComponentUsagePersistence,
  initComponentUsagePersistence,
  listComponentUsageCatalogEntries,
  lookupComponentUsageLastHits,
  pruneStaleComponentUsageSummaries,
  recordComponentUsageHit,
  shutdownComponentUsagePersistence,
} from '../componentUsagePersistence.service';

let sequelize: Sequelize;

beforeEach(async () => {
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureComponentUsageSequelizeForTests(sequelize);
  await ensureComponentUsageTables(sequelize);
  initComponentUsagePersistence();
});

afterEach(async () => {
  await shutdownComponentUsagePersistence();
  configureComponentUsageSequelizeForTests(null);
  await sequelize.close();
});

describe('componentUsagePersistence', () => {
  it('coalesces hits and persists last_hit_at', async () => {
    recordComponentUsageHit({ componentName: 'hero-section', kind: 'designer' });
    recordComponentUsageHit({ componentName: 'hero-section', kind: 'designer' });
    await flushComponentUsagePersistence();

    const row = await getComponentUsageSummaryModel(sequelize).findOne({
      where: { componentName: 'hero-section', kind: 'designer' },
    });

    expect(row).not.toBeNull();
    expect(Number(row?.hitCount)).toBe(2);

    const lastHits = await lookupComponentUsageLastHits(['hero-section'], 'designer');
    expect(lastHits.get('hero-section')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('lists catalog entries with windowed hit fields', async () => {
    recordComponentUsageHit({ componentName: 'invoice-list', kind: 'designer' });
    await flushComponentUsagePersistence();

    const entries = await listComponentUsageCatalogEntries('designer');
    const row = entries.find((entry) => entry.componentName === 'invoice-list');
    expect(row).toBeDefined();
    expect(row?.hitCount).toBe(1);
    expect(row?.hits90d).toBe(1);
    expect(row?.lastHitAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('coalesces different components into separate summary rows on flush', async () => {
    recordComponentUsageHit({ componentName: 'alpha-card', kind: 'designer' });
    recordComponentUsageHit({ componentName: 'beta-card', kind: 'designer' });
    recordComponentUsageHit({ componentName: 'alpha-card', kind: 'designer' });
    await flushComponentUsagePersistence();

    const alpha = await getComponentUsageSummaryModel(sequelize).findOne({
      where: { componentName: 'alpha-card', kind: 'designer' },
    });
    const beta = await getComponentUsageSummaryModel(sequelize).findOne({
      where: { componentName: 'beta-card', kind: 'designer' },
    });
    expect(Number(alpha?.hitCount)).toBe(2);
    expect(Number(beta?.hitCount)).toBe(1);
  });

  it('prunes summaries whose last_hit_at is older than the retention window', async () => {
    const Model = getComponentUsageSummaryModel(sequelize);
    const now = new Date();
    const stale = new Date(now.getTime() - 400 * 86_400_000);
    const fresh = new Date(now.getTime() - 30 * 86_400_000);

    await Model.create({
      componentName: 'stale-widget',
      kind: 'designer',
      hitCount: 3,
      lastHitAt: stale,
      createdAt: stale,
      updatedAt: stale,
      createdBy: null,
      updatedBy: null,
    });
    await Model.create({
      componentName: 'fresh-widget',
      kind: 'designer',
      hitCount: 1,
      lastHitAt: fresh,
      createdAt: fresh,
      updatedAt: fresh,
      createdBy: null,
      updatedBy: null,
    });

    const deleted = await pruneStaleComponentUsageSummaries(365);
    expect(deleted).toBe(1);

    const remaining = await Model.findAll({ attributes: ['componentName'] });
    expect(remaining.map((row) => row.componentName).sort()).toEqual(['fresh-widget']);
  });
});
