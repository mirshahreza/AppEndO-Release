import { describe, expect, it, vi } from 'vitest';

const findOne = vi.hoisted(() => vi.fn());
vi.mock('../../domain/base-info/baseInfoSequelizeModels', () => ({ getBaseInfoModel: () => ({ findOne }) }));

import { ensureBaseInfoCode } from '../baseInfoValidation';

describe('ensureBaseInfoCode', () => {
  it('answers 400, not a server error, for a code that is not in the list', async () => {
    findOne.mockResolvedValueOnce(null);
    await expect(ensureBaseInfoCode('nope', '100.2', 'personTypeCode'))
      .rejects.toMatchObject({ statusCode: 400, message: 'personTypeCode is invalid.' });
  });
});
