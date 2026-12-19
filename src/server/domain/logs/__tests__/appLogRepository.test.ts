import { Op } from 'sequelize';
import { afterEach, describe, expect, it, vi } from 'vitest';

const appLogModel = {
  findAll: vi.fn(async () => []),
  count: vi.fn(async () => 0),
};

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => ({ getDialect: () => 'mssql' }),
}));

vi.mock('../../retention/archiveSequelizeModels', () => ({
  getHotAppLogModel: () => appLogModel,
}));

vi.mock('../../../db/controlPlaneDatabase', () => ({
  readControlPlaneDatabaseSettings: () => ({ provider: 'sqlserver', url: '' }),
}));

vi.mock('../../../config/settingsFile', () => ({
  SETTINGS_PATH: '/tmp/settings.json',
}));

import { listAppLogsFiltered } from '../appLogRepository';

describe('appLogRepository', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('avoids duplicate id in orderBy for default sort (SQL Server compatibility)', async () => {
    await listAppLogsFiltered({ limit: 10 });

    expect(appLogModel.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        order: [['id', 'DESC']],
      }),
    );
  });

  it('keeps id as tie-breaker when sorting by another column', async () => {
    await listAppLogsFiltered({ limit: 10, sortBy: 'timestamp', sortDir: 'asc' });

    expect(appLogModel.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        order: [['createdAt', 'ASC'], ['id', 'DESC']],
      }),
    );
  });

  it('pages the default id desc list with a keyset predicate and no offset', async () => {
    await listAppLogsFiltered({ limit: 10, beforeId: 500, offset: 200 });

    expect(appLogModel.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        order: [['id', 'DESC']],
        where: { [Op.and]: [{}, { id: { [Op.lt]: '500' } }] },
      }),
    );
    expect(appLogModel.findAll).not.toHaveBeenCalledWith(
      expect.objectContaining({ offset: expect.any(Number) }),
    );
  });

  it('filters HTTP logs by requestId stored in metaJson', async () => {
    await listAppLogsFiltered({ limit: 10, requestId: 'req-abc-1' });

    expect(appLogModel.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          metaJson: { [Op.like]: '%"requestId":"req-abc-1"%' },
        }),
      }),
    );
  });
});
