import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRoleModel, getUserModel, getUserRoleModel } from '../../../domain/users/userSequelizeModels';
import { assertMayManageUser } from '../assertMayManageUser';

/** #327 A3 — who may manage whom, and that the last administrator stays. */

const { emitSecondFactorReset, removeSecondFactor, logAuthEvent, notifyAccountChange } = vi.hoisted(() => ({
  emitSecondFactorReset: vi.fn(async () => undefined),
  removeSecondFactor: vi.fn(async () => true),
  logAuthEvent: vi.fn(async () => undefined),
  notifyAccountChange: vi.fn(),
}));
vi.mock('../../auth/totp.service', () => ({ removeSecondFactor }));
vi.mock('../../auth/sessionAudit.service', () => ({ logAuthEvent }));
vi.mock('../../auth/accountChangeNotice.service', () => ({ notifyAccountChange }));

let db: Sequelize;
vi.mock('../../../db/controlPlaneSequelize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../db/controlPlaneSequelize')>()),
  getControlPlaneSequelize: () => db,
}));
vi.mock('../../../domain/users/userRolesCache', () => ({
  getCachedUserRoles: async () => null,
  setCachedUserRoles: async () => undefined,
  invalidateUserRolesCache: async () => undefined,
}));
vi.mock('../../../domain/record-events/userHistory', () => ({
  emitRoleCatalogDiff: async () => undefined,
  emitUserCreatedHistory: async () => undefined,
  emitUserDeletedHistory: async () => undefined,
  emitUserRolesDiff: async () => undefined,
  emitUserSecondFactorResetHistory: emitSecondFactorReset,
  emitUserSnapshotDiff: async () => undefined,
  loadUserHistorySnapshot: async () => null,
  stripUserHistoryPayload: (payload: unknown) => payload,
}));
vi.mock('../../../domain/record-events/functionChangeReason', () => ({ resolveFunctionChangeReason: async () => ({}) }));
vi.mock('../../../domain/record-events/changeReason', () => ({
  assertChangeReason: async () => undefined,
  parseChangeReason: () => null,
}));
vi.mock('../../edgeResponseCache', () => ({ invalidateUsersListEdgeCache: async () => undefined }));
vi.mock('../../attributes/sessionContextCache', () => ({ invalidateSessionContext: async () => undefined }));
vi.mock('../../attributes/roleAttributesCache', () => ({
  invalidateRoleAttributes: async () => undefined,
  refreshRolesCatalogCache: async () => undefined,
}));
vi.mock('../../platformEventHooks', () => ({ firePlatformEventAfterHook: () => undefined, PLATFORM_EVENT_USERS_ROLES_UPDATED: 'x' }));
vi.mock('../../auth.service', () => ({ logAuthEvent: async () => undefined }));

const { updateUserRoles } = await import('../userRoles.service');
const { createUser, deleteUserRecord, updateUser } = await import('../userCrud.service');
const { adminChangePassword, adminResetPassword } = await import('../userPassword.service');
const { lockUserAccount } = await import('../userLifecycle.service');
const { adminResetSecondFactor } = await import('../userSecondFactor.service');
const { updateRoleRecord } = await import('../roleCrud.service');

const forbidden = expect.objectContaining({ statusCode: 403 });
const actorOf = (userId: number) => ({ userId, isAdmin: true });
const addUser = async (username: string, roles: string[]): Promise<number> => {
  const row = await getUserModel(db).create({ username, email: `${username}@example.test`, passwordHash: 'x' });
  for (const roleName of roles) {
    // eslint-disable-next-line no-await-in-loop
    await getUserRoleModel(db).create({ userId: String(row.id), roleName });
  }
  return Number(row.id);
};
const rolesOf = async (userId: number): Promise<string[]> => (
  (await getUserRoleModel(db).findAll({ where: { userId: String(userId) }, raw: true })).map((row) => row.roleName).sort()
);

describe('assertMayManageUser', () => {
  const plain = { id: 9, roles: ['STAFF'] };
  it.each([
    ['ADMIN gives ADMIN', { userId: 1, roles: ['ADMIN'] }, plain, ['ADMIN'], true],
    ['DEVELOPER gives a custom role', { userId: 2, roles: ['DEVELOPER'] }, plain, ['STAFF', 'SALES'], true],
    ['DEVELOPER gives ADMIN', { userId: 2, roles: ['DEVELOPER'] }, plain, ['admin'], false],
    ['DEVELOPER gives DEVELOPER', { userId: 2, roles: ['DEVELOPER'] }, plain, ['DEVELOPER'], false],
    ['DEVELOPER raises themself', { userId: 2, roles: ['DEVELOPER'] }, { id: 2, roles: ['DEVELOPER'] }, ['DEVELOPER', 'ADMIN'], false],
    ['DEVELOPER edits their own account', { userId: 2, roles: ['DEVELOPER'] }, { id: 2, roles: ['DEVELOPER'] }, ['DEVELOPER'], true],
    ['DEVELOPER touches an ADMIN', { userId: 2, roles: ['DEVELOPER'] }, { id: 1, roles: ['ADMIN'] }, undefined, false],
    ['DEVELOPER touches another DEVELOPER', { userId: 2, roles: ['DEVELOPER'] }, { id: 3, roles: ['DEVELOPER'] }, undefined, false],
    ['a delegate touches a plain user', { userId: 4, roles: ['SUPPORT'] }, plain, undefined, true],
    ['a delegate keeps the roles as they are', { userId: 4, roles: ['SUPPORT'] }, plain, ['STAFF'], true],
    ['a delegate gives a role they lack', { userId: 4, roles: ['SUPPORT'] }, plain, ['STAFF', 'FINANCE'], false],
    ['a delegate takes a role away', { userId: 4, roles: ['SUPPORT'] }, plain, [], false],
    ['an actor without a user or role', { userId: null, roles: [] }, { id: 1, roles: ['ADMIN'] }, undefined, false],
  ])('%s', (_name, actor, target, nextRoles, allowed) => {
    const act = () => assertMayManageUser(actor, target, nextRoles);
    if (allowed) expect(act).not.toThrow();
    else expect(act).toThrow(forbidden);
  });
});

describe('user services apply the rule', () => {
  let admin: number;
  let developer: number;
  let staff: number;

  beforeEach(async () => {
    db = new Sequelize('sqlite::memory:', { logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
    for (const model of [getUserModel(db), getRoleModel(db), getUserRoleModel(db)]) {
      // eslint-disable-next-line no-await-in-loop
      await model.sync();
    }
    await getRoleModel(db).bulkCreate(['ADMIN', 'DEVELOPER', 'STAFF'].map((name) => ({ name })));
    admin = await addUser('boss', ['ADMIN']);
    developer = await addUser('dev', ['DEVELOPER']);
    staff = await addUser('staff', ['STAFF']);
  });
  afterEach(async () => { await db.close(); });

  it('stops a DEVELOPER who gives ADMIN, by role update, user update or a new user', async () => {
    await expect(updateUserRoles(actorOf(developer), developer, { roles: ['DEVELOPER', 'ADMIN'] })).rejects.toEqual(forbidden);
    await expect(updateUserRoles(actorOf(developer), staff, { roles: ['ADMIN'] })).rejects.toEqual(forbidden);
    await expect(updateUser(actorOf(developer), staff, { roles: ['ADMIN'] })).rejects.toEqual(forbidden);
    await expect(createUser(actorOf(developer), { username: 'evil', password: 'long-enough-1', roles: ['ADMIN'] })).rejects.toEqual(forbidden);
    expect(await rolesOf(developer)).toEqual(['DEVELOPER']);
    expect(await rolesOf(staff)).toEqual(['STAFF']);
    expect(await getUserModel(db).count()).toBe(3);
  });

  it('stops a DEVELOPER who acts on an ADMIN account', async () => {
    const actor = actorOf(developer);
    const audit = {};
    await expect(adminChangePassword(actor, audit, admin, 'long-enough-1')).rejects.toEqual(forbidden);
    await expect(adminResetPassword(actor, audit, admin)).rejects.toEqual(forbidden);
    await expect(updateUser(actor, admin, { email: 'mine@example.test' })).rejects.toEqual(forbidden);
    await expect(updateUserRoles(actor, admin, { roles: [] })).rejects.toEqual(forbidden);
    await expect(lockUserAccount(actor, admin)).rejects.toEqual(forbidden);
    await expect(deleteUserRecord(actor, admin)).rejects.toEqual(forbidden);
    const row = await getUserModel(db).findByPk(String(admin), { raw: true });
    expect(row).toMatchObject({ passwordHash: 'x', email: 'boss@example.test' });
  });

  it('removes a second factor only for someone who may manage the user, and tells the user', async () => {
    await expect(adminResetSecondFactor(actorOf(developer), {}, admin)).rejects.toEqual(forbidden);
    await expect(adminResetSecondFactor(actorOf(admin), {}, admin)).rejects.toMatchObject({ statusCode: 400 });
    await expect(adminResetSecondFactor(actorOf(admin), {}, 999)).rejects.toMatchObject({ statusCode: 404 });
    expect(removeSecondFactor).not.toHaveBeenCalled();

    expect((await adminResetSecondFactor(actorOf(admin), {}, staff)).body).toEqual({ success: true, wasOn: true });
    expect(removeSecondFactor).toHaveBeenCalledWith(staff);
    expect(logAuthEvent).toHaveBeenCalledWith({}, 'TOTP_RESET', expect.objectContaining({ userId: staff }));
    expect(emitSecondFactorReset).toHaveBeenCalledWith(staff);
    expect(notifyAccountChange).toHaveBeenCalledWith(staff, 'second-factor-reset');

    removeSecondFactor.mockResolvedValueOnce(false);
    notifyAccountChange.mockClear();
    expect((await adminResetSecondFactor(actorOf(admin), {}, staff)).body.wasOn).toBe(false);
    expect(notifyAccountChange).not.toHaveBeenCalled();
  });

  it('lets an ADMIN change roles, but not remove the last active administrator', async () => {
    await updateUserRoles(actorOf(admin), staff, { roles: ['DEVELOPER'] });
    expect(await rolesOf(staff)).toEqual(['DEVELOPER']);

    const lastAdmin = expect.objectContaining({ statusCode: 409 });
    await expect(updateUserRoles(actorOf(admin), admin, { roles: ['STAFF'] })).rejects.toEqual(lastAdmin);
    await expect(lockUserAccount(actorOf(admin), admin)).rejects.toEqual(lastAdmin);
    expect(await rolesOf(admin)).toEqual(['ADMIN']);

    const locked = await addUser('second', ['ADMIN']);
    await getUserModel(db).update({ locked: 1 }, { where: { id: String(locked) } });
    await expect(updateUserRoles(actorOf(admin), admin, { roles: [] })).rejects.toEqual(lastAdmin);
    await getUserModel(db).update({ locked: 0 }, { where: { id: String(locked) } });
    await updateUserRoles(actorOf(admin), admin, { roles: ['STAFF'] });
    expect(await rolesOf(admin)).toEqual(['STAFF']);
  });

  it('keeps the old roles when a role change fails half way', async () => {
    const hook = () => { throw new Error('write failed'); };
    getUserRoleModel(db).addHook('beforeCreate', 'fail', hook);
    await expect(updateUserRoles(actorOf(admin), staff, { roles: ['DEVELOPER'] })).rejects.toThrow('write failed');
    getUserRoleModel(db).removeHook('beforeCreate', 'fail');
    expect(await rolesOf(staff)).toEqual(['STAFF']);
  });

  it('does not let a role be renamed to or from a base role', async () => {
    const idOf = async (name: string) => Number((await getRoleModel(db).findOne({ where: { name }, raw: true }))?.id);
    const refused = expect.objectContaining({ statusCode: 400 });
    await expect(updateRoleRecord(actorOf(developer), await idOf('STAFF'), { name: 'admin' })).rejects.toEqual(refused);
    await expect(updateRoleRecord(actorOf(developer), await idOf('ADMIN'), { name: 'NOBODY' })).rejects.toEqual(refused);
    expect(await rolesOf(staff)).toEqual(['STAFF']);
  });
});
