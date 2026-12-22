import { Pool } from 'tarn';
import { describe, expect, it } from 'vitest';

import { buildMssqlConfigFromControlPlaneUrl } from '../mssqlControlPlaneConfig';

describe('buildMssqlConfigFromControlPlaneUrl', () => {
  it('passes only pool options that tarn accepts', async () => {
    const { pool } = buildMssqlConfigFromControlPlaneUrl(
      'sqlserver://127.0.0.1;database=AppEndOTest;user=sa;password=x;encrypt=true;trustServerCertificate=true',
    );
    const tarnPool = new Pool({
      ...pool,
      min: pool?.min ?? 0,
      max: pool?.max ?? 1,
      create: async () => ({}),
      destroy: () => undefined,
    });
    await tarnPool.destroy();
    expect(pool).toMatchObject({ reapIntervalMillis: 5_000 });
  });
});
