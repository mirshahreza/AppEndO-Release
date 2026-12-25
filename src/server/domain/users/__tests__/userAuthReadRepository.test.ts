import { afterEach, describe, expect, it, vi } from 'vitest';

import { USER_ID_SEQUENCE_START } from '../../../../core/db/database';

const models = vi.hoisted(() => ({
  user: { findOne: vi.fn() },
  userRole: { findAll: vi.fn() },
}));

vi.mock('../userSequelizeModels', () => ({
  getUserModel: () => models.user,
  getUserRoleModel: () => models.userRole,
  getUserProfileModel: () => ({}),
  getAuthRefreshTokenModel: () => ({}),
}));

vi.mock('../../../db/controlPlaneDatabase', () => ({
  readControlPlaneDatabaseSettings: () => ({ provider: 'sqlserver', url: '' }),
}));

vi.mock('../../../config/settingsFile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../config/settingsFile')>()),
  SETTINGS_PATH: '/tmp/settings.json',
}));

import { findAuthUserByEmail } from '../userRepository';

describe('userRepository auth reads', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('loads user by email with roles in assignment order', async () => {
    models.user.findOne.mockResolvedValue({
      id: String(USER_ID_SEQUENCE_START),
      email: 'admin@example.com',
      username: 'admin',
      locked: 0,
      passwordHash: 'hash',
      isBuiltin: true,
      emailVerifiedAt: null,
      mobile: null,
      mustChangePassword: false,
    });
    models.userRole.findAll.mockResolvedValue([
      { userId: String(USER_ID_SEQUENCE_START), roleName: 'ADMIN' },
      { userId: String(USER_ID_SEQUENCE_START), roleName: 'DEVELOPER' },
    ]);

    const user = await findAuthUserByEmail('  Admin@Example.com ');

    expect(models.user.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'admin@example.com' }, raw: true }),
    );
    expect(user).toMatchObject({
      id: USER_ID_SEQUENCE_START,
      email: 'admin@example.com',
      username: 'admin',
      role: 'ADMIN',
      roles: ['ADMIN', 'DEVELOPER'],
      locked: false,
      is_builtin: true,
      must_change_password: false,
    });
  });

  it('returns undefined when user is missing', async () => {
    models.user.findOne.mockResolvedValue(null);
    const user = await findAuthUserByEmail('missing@example.com');
    expect(user).toBeUndefined();
    expect(models.userRole.findAll).not.toHaveBeenCalled();
  });
});
