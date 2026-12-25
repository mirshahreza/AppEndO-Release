import bcrypt from 'bcryptjs';
import { literal, Op, type Order, type WhereOptions } from 'sequelize';
import { USER_ID_SEQUENCE_START } from '../../../core/db/database';
import {
  USERS_DEFAULT_PAGE_SIZE,
  USERS_MAX_PAGE_SIZE,
  type UsersListQuery,
} from '../../../shared/api/contracts/users/listQuery';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { containsInsensitive, containsInsensitiveSqlCondition } from '../../db/controlPlaneTextFilters';
import { accountBucket } from '../auth/authThrottleKeys';
import { clearAuthThrottles } from '../auth/authThrottleRepository';
import { normalizeRoleName } from './roleUtils';
import { buildUserPersonTypeCodeFilter } from './userPersonTypeListFilter';
import { buildUserRoleNamesFilter } from './userRoleListFilter';
import {
  loadUsernameMap,
  parseDateEnd,
  parseDateStart,
  readControlPlaneProvider,
} from './userQueryHelpers';
import {
  getAuthRefreshTokenModel,
  getUserModel,
  getUserProfileModel,
  getUserRoleModel,
  type UserAttributes,
  type UserProfileAttributes,
} from './userSequelizeModels';
import { raiseTokenVersion } from './userTokenVersion';
import { insertSqlServerUserWithIdentity } from '../../db/sqlServerIdentityUserInsert';
import {
  listWhereTreeToIr,
  parseListWhereTreeParam,
} from '../../../shared/ui/list-filter/listWhereFilter';
import { listWhereIrToSequelize } from '../../../shared/ui/list-filter/listWhereQuery';
import { DEFAULT_WHERE_OPERATORS } from '../../../shared/ui/where-builder/whereBuilderModel';
import {
  createUsersWhereFields,
  USERS_LIST_WHERE_COLUMNS,
} from '../../../shared/api/contracts/users/usersListWhere';

type AuthUserRow = {
  id: number;
  email: string;
  username: string;
  role: string;
  roles: string[];
  locked: boolean;
  password_hash: string;
  is_builtin: boolean;
  email_verified_at: Date | null;
  mobile: string | null;
  must_change_password: boolean;
};

const asBoolean = (value: unknown): boolean => value === true || value === 1 || value === '1';

/** Role names per user, in assignment order (`created_at`, then name). */
const loadRoleNamesByUserId = async (userIds: string[]): Promise<Map<number, string[]>> => {
  const byUser = new Map<number, string[]>();
  if (userIds.length === 0) return byUser;
  const rows = await getUserRoleModel().findAll({
    attributes: ['userId', 'roleName'],
    where: { userId: { [Op.in]: userIds } },
    order: [['userId', 'ASC'], ['createdAt', 'ASC'], ['roleName', 'ASC']],
    raw: true,
  });
  for (const row of rows) {
    const userId = fromDbId(row.userId);
    const list = byUser.get(userId) ?? [];
    list.push(row.roleName);
    byUser.set(userId, list);
  }
  return byUser;
};

const normalizedRoles = (roleNames: string[] | undefined): string[] => Array.from(new Set(
  (roleNames ?? []).map((roleName) => normalizeRoleName(roleName)).filter(Boolean),
));

const authUserAttributes: Array<keyof UserAttributes> = [
  'id',
  'email',
  'username',
  'locked',
  'passwordHash',
  'isBuiltin',
  'emailVerifiedAt',
  'mobile',
  'mustChangePassword',
];

const findAuthUser = async (where: WhereOptions<UserAttributes>): Promise<AuthUserRow | undefined> => {
  const row = await getUserModel().findOne({ attributes: authUserAttributes, where, raw: true });
  if (!row) return undefined;
  const roles = normalizedRoles((await loadRoleNamesByUserId([String(row.id)])).get(fromDbId(row.id)));
  return {
    id: fromDbId(row.id),
    email: row.email ?? '',
    username: row.username,
    role: roles[0] ?? '',
    roles,
    locked: Boolean(Number(row.locked)),
    password_hash: row.passwordHash,
    is_builtin: asBoolean(row.isBuiltin),
    email_verified_at: fromDbDate(row.emailVerifiedAt),
    mobile: row.mobile,
    must_change_password: asBoolean(row.mustChangePassword),
  };
};

/** Lower-cased value on SQL Server/SQLite, case-insensitive elsewhere. */
const caseInsensitiveEquals = (value: string) => {
  const trimmed = value.trim();
  const provider = readControlPlaneProvider();
  if (provider === 'postgresql') return { [Op.iLike]: trimmed.replace(/[\\%_]/g, (char) => `\\${char}`) };
  if (provider === 'mysql') return trimmed;
  return trimmed.toLowerCase();
};

export const findAuthUserByEmail = async (email: string): Promise<AuthUserRow | undefined> =>
  findAuthUser({ email: caseInsensitiveEquals(email) });

export const findAuthUserByUsername = async (username: string): Promise<AuthUserRow | undefined> =>
  findAuthUser({ username: caseInsensitiveEquals(username) });

export const findAuthUserByMobile = async (mobile: string): Promise<AuthUserRow | undefined> =>
  findAuthUser({ mobile });

export const findAuthUserRecordById = async (userId: number): Promise<AuthUserRow | undefined> =>
  findAuthUser({ id: toDbBigint(userId) });

export const findAuthUserById = async (userId: number): Promise<Omit<AuthUserRow, 'password_hash' | 'is_builtin'> | undefined> => {
  const mapped = await findAuthUser({ id: toDbBigint(userId) });
  if (!mapped) return undefined;
  const { password_hash: _password, is_builtin: _builtin, ...rest } = mapped;
  return rest;
};

const listProfileAttributes: Array<keyof UserProfileAttributes> = [
  'userId',
  'firstname',
  'lastname',
  'fathername',
  'grandfathername',
  'nickname',
  'nationalCode',
  'birthYear',
  'birthMonth',
  'birthDay',
  'genderCode',
  'personTypeCode',
  'companyName',
  'registrationNumber',
  'website',
  'profileImageMime',
  'profileImageSize',
  'updatedAt',
];

type ListProfile = Partial<UserProfileAttributes>;

const mapListUserRow = (
  row: UserAttributes,
  profile: ListProfile | undefined,
  roleNames: string[] | undefined,
  usernameById: Map<number, string>,
) => {
  const roles = normalizedRoles(roleNames);
  const lockedBy = fromDbIdOrNull(row.lockedBy);
  const unlockedBy = fromDbIdOrNull(row.unlockedBy);
  const createdBy = fromDbIdOrNull(row.createdBy);
  const updatedBy = fromDbIdOrNull(row.updatedBy);
  const nameOf = (id: number | null) => (id !== null ? usernameById.get(id) ?? null : null);
  return {
  id: fromDbId(row.id),
  username: row.username,
  email: row.email,
  locked: Number(row.locked),
  locked_at: fromDbDate(row.lockedAt),
  locked_by: lockedBy,
  locked_by_username: nameOf(lockedBy),
  unlocked_at: fromDbDate(row.unlockedAt),
  unlocked_by: unlockedBy,
  unlocked_by_username: nameOf(unlockedBy),
  is_builtin: asBoolean(row.isBuiltin),
  created_at: fromDbDate(row.createdAt),
  created_by: createdBy,
  created_by_username: nameOf(createdBy),
  updated_at: fromDbDate(row.updatedAt),
  updated_by: updatedBy,
  updated_by_username: nameOf(updatedBy),
  firstname: profile?.firstname ?? null,
  lastname: profile?.lastname ?? null,
  fathername: profile?.fathername ?? null,
  grandfathername: profile?.grandfathername ?? null,
  nickname: profile?.nickname ?? null,
  national_code: profile?.nationalCode ?? null,
  birth_year: profile?.birthYear ?? null,
  birth_month: profile?.birthMonth ?? null,
  birth_day: profile?.birthDay ?? null,
  gender_code: profile?.genderCode ?? null,
  person_type_code: profile?.personTypeCode ?? null,
  company_name: profile?.companyName ?? null,
  registration_number: profile?.registrationNumber ?? null,
  website: profile?.website ?? null,
  profile_image_mime: profile?.profileImageMime ?? null,
  profile_image_size: profile?.profileImageSize ?? null,
  profile_updated_at: fromDbDate(profile?.updatedAt ?? null)?.toISOString() ?? null,
  has_profile_image: (profile?.profileImageSize ?? 0) > 0,
  has_profile_image_xs: Boolean(profile?.profileImageMime?.trim()),
  roles,
  role: roles[0] ?? '',
  };
};

/** `id IN (SELECT user_id FROM <table> WHERE <condition>)` — a user-relation filter on `base_users`. */
const userIdIn = (table: string, condition: string): WhereOptions => ({
  id: { [Op.in]: literal(`(SELECT user_id FROM ${table} WHERE ${condition})`) },
});

const profileContainsAny = (columns: string[], needle: string): WhereOptions => userIdIn(
  'base_user_profiles',
  columns.map((column) => containsInsensitiveSqlCondition(column, needle)).join(' OR '),
);

const buildUsersWhere = (query: UsersListQuery): WhereOptions<UserAttributes> => {
  const and: WhereOptions[] = [];

  if (query.email?.trim()) {
    const needle = query.email.trim();
    and.push({
      [Op.or]: [
        { email: containsInsensitive(needle) },
        { username: containsInsensitive(needle) },
      ],
    });
  }

  if (query.full_name?.trim()) {
    and.push(profileContainsAny(['firstname', 'lastname', 'company_name'], query.full_name.trim()));
  }

  if (query.roles?.trim()) {
    and.push(userIdIn('base_user_roles', containsInsensitiveSqlCondition('role_name', query.roles.trim())));
  }

  if (query.roleNames?.trim()) {
    const roleNames = query.roleNames
      .split(',')
      .map((role) => role.trim().toUpperCase())
      .filter(Boolean);
    const roleFilter = buildUserRoleNamesFilter(roleNames, query.roleMatch ?? 'or');
    if (roleFilter) {
      and.push(roleFilter);
    }
  }

  if (query.personTypeCode?.trim()) {
    const personTypeFilter = buildUserPersonTypeCodeFilter(query.personTypeCode);
    if (personTypeFilter) {
      and.push(personTypeFilter);
    }
  }

  if (query.search?.trim()) {
    const needle = query.search.trim();
    const searchOr: WhereOptions[] = [
      { username: containsInsensitive(needle) },
      { email: containsInsensitive(needle) },
      profileContainsAny(
        [
          'firstname',
          'lastname',
          'fathername',
          'grandfathername',
          'nickname',
          'national_code',
          'company_name',
          'registration_number',
          'website',
        ],
        needle,
      ),
    ];
    if (/^\d+$/.test(needle)) {
      searchOr.push({ id: toDbBigint(Number(needle)) });
    }
    and.push({ [Op.or]: searchOr });
  }

  if (query.locked === 'true') {
    and.push({ locked: { [Op.ne]: 0 } });
  } else if (query.locked === 'false') {
    and.push({ locked: 0 });
  }

  if (query.createdFrom?.trim()) {
    and.push({ createdAt: { [Op.gte]: parseDateStart(query.createdFrom) } });
  }
  if (query.createdTo?.trim()) {
    and.push({ createdAt: { [Op.lte]: parseDateEnd(query.createdTo) } });
  }
  if (query.updatedFrom?.trim()) {
    and.push({ updatedAt: { [Op.gte]: parseDateStart(query.updatedFrom) } });
  }
  if (query.updatedTo?.trim()) {
    and.push({ updatedAt: { [Op.lte]: parseDateEnd(query.updatedTo) } });
  }

  if (query.where?.trim()) {
    const fields = createUsersWhereFields();
    const tree = parseListWhereTreeParam(query.where, fields, DEFAULT_WHERE_OPERATORS);
    const compiled = listWhereIrToSequelize(
      tree ? listWhereTreeToIr(tree, DEFAULT_WHERE_OPERATORS) : null,
      USERS_LIST_WHERE_COLUMNS,
      Op as unknown as Record<string, symbol>,
      (value) => containsInsensitive(value),
    );
    if (compiled) {
      and.push(compiled as WhereOptions);
    }
  }

  return (and.length > 0 ? { [Op.and]: and } : {}) as WhereOptions<UserAttributes>;
};

/** Profile column of the listed user, for sorting (NULL when the user has no profile, as a LEFT JOIN gives). */
const profileColumnOf = (column: string) => {
  const sequelize = getControlPlaneSequelize();
  const qi = sequelize.getQueryInterface();
  const userId = `${qi.quoteIdentifier(getUserModel().name)}.${qi.quoteIdentifier('id')}`;
  return literal(`(SELECT p.${column} FROM base_user_profiles p WHERE p.user_id = ${userId})`);
};

const buildUsersOrderBy = (query: UsersListQuery): Order => {
  const sortDir = query.sortDir === 'asc' ? 'ASC' : 'DESC';
  switch (query.sortBy) {
    case 'email':
      return [['email', sortDir], ['id', 'DESC']];
    case 'full_name':
      return [
        [profileColumnOf('company_name'), sortDir],
        [profileColumnOf('firstname'), sortDir],
        [profileColumnOf('lastname'), sortDir],
        ['id', 'DESC'],
      ];
    case 'updated_at':
      return [['updatedAt', sortDir], ['id', 'DESC']];
    case 'created_at':
    default:
      return [['createdAt', sortDir], ['id', 'DESC']];
  }
};

const userListAttributes: Array<keyof UserAttributes> = [
  'id',
  'username',
  'email',
  'locked',
  'lockedAt',
  'lockedBy',
  'unlockedAt',
  'unlockedBy',
  'isBuiltin',
  'createdAt',
  'createdBy',
  'updatedAt',
  'updatedBy',
];

const fetchListUserRows = async (query: UsersListQuery = {}) => {
  const where = buildUsersWhere(query);
  const order = buildUsersOrderBy(query);
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(USERS_MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? USERS_DEFAULT_PAGE_SIZE));
  const offset = (page - 1) * pageSize;

  const [rows, total] = await Promise.all([
    getUserModel().findAll({
      attributes: userListAttributes,
      where,
      order,
      offset,
      limit: pageSize,
      raw: true,
    }),
    getUserModel().count({ where }),
  ]);
  const ids = rows.map((row) => String(row.id));
  const [profiles, rolesByUser, usernameById] = await Promise.all([
    ids.length > 0
      ? getUserProfileModel().findAll({
        attributes: listProfileAttributes,
        where: { userId: { [Op.in]: ids } },
        raw: true,
      })
      : Promise.resolve([]),
    loadRoleNamesByUserId(ids),
    loadUsernameMap(rows.flatMap((row) => [
      fromDbIdOrNull(row.createdBy),
      fromDbIdOrNull(row.updatedBy),
      fromDbIdOrNull(row.lockedBy),
      fromDbIdOrNull(row.unlockedBy),
    ])),
  ]);
  const profileByUser = new Map(profiles.map((profile) => [fromDbId(profile.userId), profile]));
  return {
    items: rows.map((row) => mapListUserRow(
      row,
      profileByUser.get(fromDbId(row.id)),
      rolesByUser.get(fromDbId(row.id)),
      usernameById,
    )),
    totalCount: total,
  };
};

export async function countAllUsers(): Promise<number> {
  return getUserModel().count();
}

async function listUsersRows() {
  const result = await fetchListUserRows();
  return result.items;
}

export async function listUsersFilteredRows(query: UsersListQuery = {}) {
  return fetchListUserRows(query);
}

const BOOTSTRAP_ADMIN_PLACEHOLDER_HASH = bcrypt.hashSync('__appendo_install_bootstrap_admin__', 10);

const ensureAdminRoleAssigned = async (userId: number): Promise<void> => {
  const actorId = toDbBigint(userId);
  const existing = await getUserRoleModel().findOne({
    attributes: ['userId'],
    where: { userId: actorId, roleName: 'ADMIN' },
    raw: true,
  });
  if (!existing) {
    await getUserRoleModel().create({ userId: actorId, roleName: 'ADMIN', createdBy: actorId });
  }
};

const findUserIdOnly = (where: WhereOptions<UserAttributes>) =>
  getUserModel().findOne({ attributes: ['id'], where, raw: true });

export async function assignBootstrapAdminRole(userId: number = USER_ID_SEQUENCE_START): Promise<void> {
  await ensureAdminRoleAssigned(userId);
}

type EnsureBootstrapAdminUserOptions = {
  /** When false, only ensure the stub user exists — roles must be seeded before assignment. */
  assignAdminRole?: boolean;
};

/** Ensures the builtin install admin stub (username `admin`, id {@link USER_ID_SEQUENCE_START}) exists for audit columns. */
export async function ensureBootstrapAdminUser(
  options: EnsureBootstrapAdminUserOptions = {},
): Promise<number> {
  const assignAdminRole = options.assignAdminRole ?? true;
  const adminId = USER_ID_SEQUENCE_START;

  const existingById = await findUserIdOnly({ id: toDbBigint(adminId) });
  if (existingById) {
    if (assignAdminRole) {
      await ensureAdminRoleAssigned(adminId);
    }
    return adminId;
  }

  const existingByUsername = await findUserIdOnly({ username: 'admin' });
  if (existingByUsername) {
    const resolvedId = fromDbId(existingByUsername.id);
    if (assignAdminRole) {
      await ensureAdminRoleAssigned(resolvedId);
    }
    return resolvedId;
  }

  if (readControlPlaneProvider() === 'sqlserver') {
    await insertSqlServerUserWithIdentity({
      id: adminId,
      username: 'admin',
      email: null,
      passwordHash: BOOTSTRAP_ADMIN_PLACEHOLDER_HASH,
    });
  } else {
    await getUserModel().create({
      id: toDbBigint(adminId),
      username: 'admin',
      email: null,
      passwordHash: BOOTSTRAP_ADMIN_PLACEHOLDER_HASH,
      isBuiltin: true,
      createdBy: toDbBigint(adminId),
      updatedBy: toDbBigint(adminId),
    });
  }

  if (assignAdminRole) {
    await ensureAdminRoleAssigned(adminId);
  }
  return adminId;
}

export async function upsertInstallAdminUser(input: {
  username: string;
  email: string;
  passwordHash: string;
  existingAdminId?: number;
}): Promise<number> {
  if (input.existingAdminId) {
    const selfActorId = toDbBigint(input.existingAdminId);
    await getUserModel().update(
      {
        username: input.username,
        email: input.email,
        passwordHash: input.passwordHash,
        createdBy: selfActorId,
        updatedAt: new Date(),
        updatedBy: selfActorId,
      },
      { where: { id: selfActorId } },
    );
    return input.existingAdminId;
  }

  const adminId = USER_ID_SEQUENCE_START;
  const selfActorId = toDbBigint(adminId);
  const existing = await findUserIdOnly({ id: selfActorId });

  if (existing) {
    await getUserModel().update(
      {
        username: input.username,
        email: input.email,
        passwordHash: input.passwordHash,
        createdBy: selfActorId,
        updatedAt: new Date(),
        updatedBy: selfActorId,
      },
      { where: { id: selfActorId } },
    );
  } else if (readControlPlaneProvider() === 'sqlserver') {
    await insertSqlServerUserWithIdentity({
      id: adminId,
      username: input.username,
      email: input.email,
      passwordHash: input.passwordHash,
    });
  } else {
    await getUserModel().create({
      id: selfActorId,
      username: input.username,
      email: input.email,
      passwordHash: input.passwordHash,
      isBuiltin: true,
      createdBy: selfActorId,
      updatedBy: selfActorId,
    });
  }

  await ensureAdminRoleAssigned(adminId);

  return adminId;
}

export async function insertUser(
  username: string,
  email: string | null,
  passwordHash: string,
  actorId: number | null,
) {
  await getUserModel().create({
    username,
    email,
    passwordHash,
    createdBy: toDbBigintOrNull(actorId),
    updatedBy: toDbBigintOrNull(actorId),
  });
}

export async function findUserIdByUsername(username: string) {
  const row = await getUserModel().findOne({
    attributes: ['id'],
    where: { username },
    order: [['id', 'DESC']],
    raw: true,
  });
  return row ? { id: fromDbId(row.id) } : undefined;
}

export async function findUserIdEmailUsername(userId: number) {
  const row = await getUserModel().findOne({
    attributes: ['id', 'email', 'username'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });
  if (!row) return undefined;
  return { id: fromDbId(row.id), email: row.email, username: row.username };
}

/** Who a message goes to on any channel: email for EMAIL, mobile for PUSH and SMS-style HTTP channels. */
export async function findUserMessagingContact(userId: number) {
  const row = await getUserModel().findOne({
    attributes: ['id', 'username', 'email', 'mobile'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });
  if (!row) return undefined;
  return {
    id: fromDbId(row.id),
    username: row.username,
    email: (row.email ?? '').trim(),
    mobile: (row.mobile ?? '').trim(),
  };
}

export async function findUserIdEmail(userId: number) {
  const row = await getUserModel().findOne({
    attributes: ['id', 'email'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });
  if (!row) return undefined;
  return { id: fromDbId(row.id), email: row.email ?? '' };
}

/** Safe user snapshot for workflow Actions — no password hash or binary profile image. */
export async function findUserWorkflowSummary(userId: number) {
  const row = await getUserModel().findOne({
    attributes: ['id', 'username', 'email', 'locked', 'isBuiltin', 'mobile'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });
  if (!row) return undefined;

  const [roleNames, profile] = await Promise.all([
    loadRoleNamesByUserId([String(row.id)]),
    getUserProfileModel().findOne({
      attributes: ['firstname', 'lastname', 'nickname', 'companyName', 'personTypeCode'],
      where: { userId: toDbBigint(userId) },
      raw: true,
    }),
  ]);
  const roles = (roleNames.get(fromDbId(row.id)) ?? [])
    .map((roleName) => normalizeRoleName(roleName))
    .filter(Boolean);
  const personName = [profile?.firstname, profile?.lastname].filter(Boolean).join(' ').trim();
  const displayName =
    (profile?.nickname && profile.nickname.trim()) ||
    personName ||
    (profile?.companyName && profile.companyName.trim()) ||
    row.username;

  return {
    userId: fromDbId(row.id),
    username: row.username,
    email: row.email ?? null,
    mobile: row.mobile ?? null,
    locked: Number(row.locked) !== 0,
    isBuiltin: asBoolean(row.isBuiltin),
    roles,
    displayName,
    firstname: profile?.firstname ?? null,
    lastname: profile?.lastname ?? null,
    nickname: profile?.nickname ?? null,
    companyName: profile?.companyName ?? null,
    personTypeCode: profile?.personTypeCode ?? null,
  };
}

export async function findUserId(userId: number) {
  const row = await findUserIdOnly({ id: toDbBigint(userId) });
  return row ? { id: fromDbId(row.id) } : undefined;
}

export async function findUserIdBuiltin(userId: number) {
  const row = await getUserModel().findOne({
    attributes: ['id', 'isBuiltin'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });
  if (!row) return undefined;
  return { id: fromDbId(row.id), is_builtin: asBoolean(row.isBuiltin) ? 1 : 0 };
}

export async function findUserPasswordHash(userId: number) {
  const row = await getUserModel().findOne({
    attributes: ['id', 'passwordHash'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });
  if (!row) return undefined;
  return { id: fromDbId(row.id), password_hash: row.passwordHash };
}

/** Lets the user sign in at once. The counters are only a delay, so a failure here is not an error. */
async function clearSignInWait(userId: number) {
  try {
    await clearAuthThrottles([accountBucket({ userId })]);
  } catch {
    // The table is missing during an upgrade; the wait ends by itself.
  }
}

/** Another address is not verified until its owner confirms it, whoever changed it. */
export async function updateUserEmail(email: string | null, actorId: number | null, userId: number) {
  await getUserModel().update(
    { emailVerifiedAt: null },
    {
      where: {
        id: toDbBigint(userId),
        ...(email === null ? {} : { [Op.or]: [{ email: null }, { email: { [Op.ne]: email } }] }),
      },
    },
  );
  await getUserModel().update(
    {
      email,
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(userId) } },
  );
}

/**
 * #437 — every password write states the forced-change flag: `true` when someone other than the
 * user chose the password (admin reset or admin-set password), `false` when the user chose it.
 * A new password also ends every session of the user (#327, L4) and any wait after failed sign-ins.
 */
export async function updateUserPasswordHash(
  passwordHash: string,
  userId: number,
  mustChangePassword: boolean,
) {
  await getUserModel().update(
    { passwordHash, mustChangePassword },
    { where: { id: toDbBigint(userId) } },
  );
  await revokeUserRefreshTokens(userId);
  await clearSignInWait(userId);
}

/** The same password hashed again at the current cost: sessions stay. Skipped if it changed meanwhile. */
export async function replacePasswordHashOfSamePassword(userId: number, oldHash: string, newHash: string) {
  await getUserModel().update(
    { passwordHash: newHash },
    { where: { id: toDbBigint(userId), passwordHash: oldHash } },
  );
}

export async function updateUserUpdatedBy(actorId: number | null, userId: number) {
  await getUserModel().update(
    {
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(userId) } },
  );
}

/** Marks `email` verified. False when the user has another address by now. */
export async function updateUserEmailVerifiedAt(userId: number, email: string): Promise<boolean> {
  const now = new Date();
  const [count] = await getUserModel().update(
    { emailVerifiedAt: now, updatedAt: now },
    { where: { id: toDbBigint(userId), email: caseInsensitiveEquals(email) } },
  );
  return count > 0;
}

export async function updateUserLastLoginAt(userId: number) {
  await getUserModel().update(
    { lastLoginAt: new Date() },
    { where: { id: toDbBigint(userId) } },
  );
}

export async function deleteUserProfile(userId: number) {
  await getUserProfileModel().destroy({ where: { userId: toDbBigint(userId) } });
}

export async function deleteUser(userId: number) {
  await getUserModel().destroy({ where: { id: toDbBigint(userId) } });
}

/** An administrator's lock. It ends the user's sessions too, on every path that locks (#327, L3). */
export async function lockUser(actorId: number | null, userId: number) {
  const now = new Date();
  await getUserModel().update(
    {
      locked: 1,
      lockedAt: now,
      lockedBy: toDbBigintOrNull(actorId),
      unlockedAt: null,
      unlockedBy: null,
    },
    { where: { id: toDbBigint(userId) } },
  );
  await revokeUserRefreshTokens(userId);
}

export async function unlockUser(actorId: number | null, userId: number) {
  const now = new Date();
  await getUserModel().update(
    {
      locked: 0,
      lockedAt: null,
      lockedBy: null,
      unlockedAt: now,
      unlockedBy: toDbBigintOrNull(actorId),
      loginFailCount: 0,
      loginFailLastAt: null,
    },
    { where: { id: toDbBigint(userId) } },
  );
  await clearSignInWait(userId);
}

/** Ends every session. The access tokens already given out stop working on admin routes too (#327, M3). */
export async function revokeUserRefreshTokens(userId: number) {
  await getAuthRefreshTokenModel().update(
    { revokedAt: new Date() },
    { where: { userId: toDbBigint(userId), revokedAt: null } },
  );
  await raiseTokenVersion(userId);
}
