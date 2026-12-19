import { getUserRolesForRequest } from '../../domain/users/userRoleRepository';
import {
  getUserProfileContextRow,
  listUserAttributeRows,
  type SettingsAttributeWithValueRow,
  type UserProfileContextRow,
} from '../../domain/attributes/valueRepository';
import {
  listActiveProfileFieldSettingRows,
  type ProfileFieldSettingRow,
} from '../../domain/profile/profileFieldSettingsRepository';
import type { AttributeVisibility } from '../../../shared/api/contracts/attributes/types';
import {
  SESSION_CONTEXT_IDENTITY_META_KEYS,
  SESSION_CONTEXT_SHELL_IDENTITY_REVISION,
  SESSION_CONTEXT_SHELL_IDENTITY_REVISION_KEY,
  SESSION_CONTEXT_SYSTEM_ACCOUNT_FIELDS,
  SESSION_CONTEXT_SYSTEM_PROFILE_FIELD_SET,
  SESSION_CONTEXT_SYSTEM_PROFILE_FIELDS,
  USER_ACCOUNT_CONTEXT_FIELDS,
  clientContextHasShellIdentity,
  type SessionContextBlob,
} from '../../../shared/api/contracts/settings/sessionContext';
import { scopeContextKey } from '../../../shared/api/contracts/record-policy';
import { getSessionContextBlob } from '../../domain/settings/sessionContextSettingsRepository';
import { Op } from 'sequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getUserModel, getUserProfileModel } from '../../domain/users/userSequelizeModels';
import { normalizeRoleName } from '../../domain/users/roleUtils';
import { getRoleAttributeRows } from './roleAttributesCache';
import { parseStoredAttributeValue } from './valueValidation';
import {
  getCachedSessionContext,
  setCachedSessionContext,
  type CachedSessionContext,
} from './sessionContextCache';
import { mergeAppContextEntries } from './sessionContextAppEntries';
import { runSessionContextPackageProviders } from './sessionContextPackageProviders';
import type { MergedContextEntry } from './sessionContextTypes';
import type { AllowedProfileField } from './profileFields';
import {
  resolveScopeDimensionSnapshots,
  type ScopeDimensionSnapshot,
} from '../record-policy/resolveScopeMemberships';
import { serverContextHasRecordScopeKeys } from '../record-policy/sessionScope.service';
// appendo-package:private-vertical:start
import { resolveVerticalMemberShellIdentityOverlay } from '../../verticals/serverVerticalImportBridge';
// appendo-package:private-vertical:end

type SessionContextSlices = {
  serverContext: Record<string, unknown>;
  clientContext: Record<string, unknown>;
};

type UserAccountContextRow = {
  id: number;
  username: string;
  email: string | null;
  mobile: string | null;
};

const hasResolvedValue = (value: unknown): value is NonNullable<unknown> =>
  value !== null && value !== undefined;

export const splitContextByVisibility = (
  merged: Record<string, MergedContextEntry>,
): SessionContextSlices => {
  const serverContext: Record<string, unknown> = {};
  const clientContext: Record<string, unknown> = {};

  for (const [contextKey, entry] of Object.entries(merged)) {
    if (entry.visibility === 'SERVER' || entry.visibility === 'BOTH') {
      serverContext[contextKey] = entry.value;
    }
    if (entry.visibility === 'CLIENT' || entry.visibility === 'BOTH') {
      clientContext[contextKey] = entry.value;
    }
  }

  return { serverContext, clientContext };
};

export const mergeSessionContextEntries = (
  userRows: SettingsAttributeWithValueRow[],
  roleRows: SettingsAttributeWithValueRow[],
): Record<string, MergedContextEntry> => {
  const merged: Record<string, MergedContextEntry> = {};

  for (const row of roleRows) {
    const value = parseStoredAttributeValue(row.value_text);
    if (!hasResolvedValue(value)) continue;

    merged[`role.${row.key}`] = { value, visibility: row.visibility };
  }

  for (const row of userRows) {
    const userValue = parseStoredAttributeValue(row.value_text);
    if (!hasResolvedValue(userValue)) continue;

    merged[`user.${row.key}`] = { value: userValue, visibility: row.visibility };
  }

  return merged;
};

/** Per-role attribute namespaces (`roles.<ROLE>.<key>`) alongside merged `role.*` keys. */
export const mergePerRoleSessionContextEntries = (
  roleRowsByPriority: SettingsAttributeWithValueRow[][],
  roleNames: string[],
): Record<string, MergedContextEntry> => {
  const merged: Record<string, MergedContextEntry> = {};

  roleRowsByPriority.forEach((roleRows, index) => {
    const roleName = normalizeRoleName(roleNames[index]);
    if (!roleName) return;

    for (const row of roleRows) {
      const value = parseStoredAttributeValue(row.value_text);
      if (!hasResolvedValue(value)) continue;

      merged[`roles.${roleName}.${row.key}`] = { value, visibility: row.visibility };
    }
  });

  return merged;
};

const ROLE_CONTEXT_KEY_PREFIXES = ['role.', 'roles.'] as const;

const contextKeyIsRoleDerived = (key: string): boolean =>
  ROLE_CONTEXT_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));

const stripRoleDerivedKeys = (record: Record<string, unknown>): Record<string, unknown> => {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (contextKeyIsRoleDerived(key)) continue;
    next[key] = value;
  }
  return next;
};

export const stripRoleAttributesFromCachedContext = (
  payload: CachedSessionContext,
): CachedSessionContext => ({
  serverContext: stripRoleDerivedKeys(payload.serverContext),
  clientContext: stripRoleDerivedKeys(payload.clientContext),
});

const readRoleNamesFromCachedContext = (context: CachedSessionContext): string[] => {
  const raw = context.serverContext['sys.roles'] ?? context.clientContext['sys.roles'];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((role) => normalizeRoleName(role))
    .filter(Boolean);
};

export const hydrateCachedSessionContextWithRoleAttributes = async (
  payload: CachedSessionContext,
  roleNames?: string[],
): Promise<CachedSessionContext> => {
  const orderedRoles = (roleNames && roleNames.length > 0
    ? roleNames
    : readRoleNamesFromCachedContext(payload))
    .map((role) => normalizeRoleName(role))
    .filter(Boolean);
  if (orderedRoles.length === 0) {
    return payload;
  }

  const roleRowsByPriority = await Promise.all(
    orderedRoles.map((roleName) => getRoleAttributeRows(roleName)),
  );
  const flattenedRoleRows = flattenMultiRoleRows(roleRowsByPriority);
  const roleMerged = {
    ...mergeSessionContextEntries([], flattenedRoleRows),
    ...mergePerRoleSessionContextEntries(roleRowsByPriority, orderedRoles),
  };
  const roleSlices = splitContextByVisibility(roleMerged);

  return {
    serverContext: {
      ...payload.serverContext,
      ...roleSlices.serverContext,
    },
    clientContext: {
      ...payload.clientContext,
      ...roleSlices.clientContext,
    },
  };
};

export type UserIdentityProfileRow = {
  firstname: string | null;
  lastname: string | null;
  company_name: string | null;
  person_type_code: string | null;
  profile_image: boolean;
  has_profile_image_xs: boolean;
  profile_updated_at: string | null;
};

export const mergeProfileContextEntries = (
  profileFieldSettings: ProfileFieldSettingRow[],
  profile: UserProfileContextRow | null,
): Record<string, MergedContextEntry> => {
  const merged: Record<string, MergedContextEntry> = {};
  if (!profile) {
    return merged;
  }

  for (const setting of profileFieldSettings) {
    if (setting.visibility === 'NONE') continue;
    if (SESSION_CONTEXT_SYSTEM_PROFILE_FIELD_SET.has(setting.profile_field)) continue;
    const field = setting.profile_field as AllowedProfileField;
    const value = profile[field];
    if (!hasResolvedValue(value)) continue;

    merged[`user.${setting.context_key}`] = {
      value,
      visibility: setting.visibility,
    };
  }

  return merged;
};

const mergeSystemContextEntries = (
  roles: string[],
): Record<string, MergedContextEntry> => ({
  [SESSION_CONTEXT_SHELL_IDENTITY_REVISION_KEY]: {
    value: SESSION_CONTEXT_SHELL_IDENTITY_REVISION,
    visibility: 'BOTH',
  },
  'sys.roles': {
    value: roles,
    visibility: 'BOTH',
  },
  'user.roles': {
    value: roles,
    visibility: 'BOTH',
  },
  'sys.functionAccess': {
    value: true,
    visibility: 'BOTH',
  },
});

/** Built-in org/geo membership id sets — server-only for Record Policy. */
export const mergeRecordScopeContextEntries = (
  scope: Record<string, ScopeDimensionSnapshot>,
): Record<string, MergedContextEntry> => {
  const merged: Record<string, MergedContextEntry> = {};
  for (const [dimensionKey, entry] of Object.entries(scope)) {
    merged[scopeContextKey(dimensionKey)] = {
      value: entry.ids,
      visibility: 'SERVER',
    };
  }
  return merged;
};

const channelsToVisibility = (server: boolean, client: boolean): AttributeVisibility => {
  if (server && client) return 'BOTH';
  if (server) return 'SERVER';
  return 'CLIENT';
};

/** Shell identity — always in context; clients must not use a parallel /api/profile display path. */
export const mergeIdentityContextEntries = (
  account: UserAccountContextRow | null,
  identity: UserIdentityProfileRow | null,
): Record<string, MergedContextEntry> => {
  const merged: Record<string, MergedContextEntry> = {};

  if (account) {
    for (const field of SESSION_CONTEXT_SYSTEM_ACCOUNT_FIELDS) {
      const value = field.field === 'id' ? account.id : account[field.field];
      merged[field.contextKey] = {
        value: value ?? null,
        visibility: channelsToVisibility(field.server, field.client),
      };
    }
  }

  if (identity) {
    for (const field of SESSION_CONTEXT_SYSTEM_PROFILE_FIELDS) {
      if (field.profileField === 'profile_image') {
        merged[field.contextKey] = {
          value: identity.profile_image,
          visibility: channelsToVisibility(field.server, field.client),
        };
        merged[SESSION_CONTEXT_IDENTITY_META_KEYS.hasProfileImageXs] = {
          value: identity.has_profile_image_xs,
          visibility: 'BOTH',
        };
        merged[SESSION_CONTEXT_IDENTITY_META_KEYS.profileUpdatedAt] = {
          value: identity.profile_updated_at,
          visibility: 'BOTH',
        };
        continue;
      }

      const value = (() => {
        switch (field.profileField) {
          case 'firstname':
            return identity.firstname;
          case 'lastname':
            return identity.lastname;
          case 'company_name':
            return identity.company_name;
          case 'person_type_code':
            return identity.person_type_code;
          default:
            return null;
        }
      })();
      merged[field.contextKey] = {
        value: value ?? null,
        visibility: channelsToVisibility(field.server, field.client),
      };
    }
  }

  return merged;
};

const mergeUserAccountContextEntries = (
  account: UserAccountContextRow | null,
  blob: SessionContextBlob,
): Record<string, MergedContextEntry> => {
  const merged: Record<string, MergedContextEntry> = {};
  if (!account) return merged;

  for (const field of USER_ACCOUNT_CONTEXT_FIELDS) {
    // System account identity is owned by mergeIdentityContextEntries.
    if (field.field === 'id' || field.field === 'username' || field.field === 'email') {
      continue;
    }
    const channels = blob.userAccount[field.field];
    if (!channels || (!channels.server && !channels.client)) continue;

    const value = account[field.field];
    if (!hasResolvedValue(value)) continue;

    merged[field.contextKey] = {
      value,
      visibility: channelsToVisibility(channels.server, channels.client),
    };
  }

  return merged;
};

const combineMergedContextEntries = (
  ...parts: Array<Record<string, MergedContextEntry>>
): Record<string, MergedContextEntry> => Object.assign({}, ...parts);

/** Oldest role assignment (first in list) wins when multiple roles share the same key. */
export const flattenMultiRoleRows = (
  roleRowsByPriority: SettingsAttributeWithValueRow[][],
): SettingsAttributeWithValueRow[] => {
  const seenKeys = new Set<string>();
  const effective: SettingsAttributeWithValueRow[] = [];

  for (const roleRows of roleRowsByPriority) {
    for (const row of roleRows) {
      if (seenKeys.has(row.key)) continue;

      const value = parseStoredAttributeValue(row.value_text);
      if (!hasResolvedValue(value)) continue;

      seenKeys.add(row.key);
      effective.push(row);
    }
  }

  return effective;
};

export const loadRoleRowsForRoles = async (
  roles: string[],
): Promise<SettingsAttributeWithValueRow[][]> =>
  Promise.all(roles.map((roleName) => getRoleAttributeRows(roleName)));

async function getUserAccountContextRow(userId: number): Promise<UserAccountContextRow | null> {
  const row = await getUserModel().findOne({
    attributes: ['id', 'username', 'email', 'mobile'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });
  if (!row) return null;
  return {
    id: fromDbId(row.id),
    username: row.username,
    email: row.email,
    mobile: row.mobile,
  };
}

async function getUserIdentityProfileRow(userId: number): Promise<UserIdentityProfileRow | null> {
  const row = await getUserProfileModel().findOne({
    attributes: [
      'firstname',
      'lastname',
      'companyName',
      'personTypeCode',
      'profileImageMime',
      'profileImageSize',
      'updatedAt',
    ],
    where: { userId: toDbBigint(userId) },
    raw: true,
  });
  if (!row) {
    return {
      firstname: null,
      lastname: null,
      company_name: null,
      person_type_code: null,
      profile_image: false,
      has_profile_image_xs: false,
      profile_updated_at: null,
    };
  }

  let hasImage = (row.profileImageSize ?? 0) > 0 || Boolean(row.profileImageMime?.trim());
  if (!hasImage) {
    // Some legacy rows store bytes without mime/size — detect without loading blobs.
    const presence = await getUserProfileModel().findOne({
      attributes: ['userId'],
      where: {
        userId: toDbBigint(userId),
        [Op.or]: [
          { profileImageBodyXs: { [Op.ne]: null } },
          { profileImageBody: { [Op.ne]: null } },
        ],
      },
      raw: true,
    });
    hasImage = Boolean(presence);
  }

  return {
    firstname: row.firstname,
    lastname: row.lastname,
    company_name: row.companyName,
    person_type_code: row.personTypeCode,
    profile_image: hasImage,
    has_profile_image_xs: hasImage,
    profile_updated_at: fromDbDate(row.updatedAt)?.toISOString() ?? null,
  };
}

const resolveSessionContextSlices = (
  userRows: SettingsAttributeWithValueRow[],
  profileFieldSettings: ProfileFieldSettingRow[] = [],
  profile: UserProfileContextRow | null = null,
  roles: string[] = [],
  account: UserAccountContextRow | null = null,
  blob: SessionContextBlob = { version: 1, userAccount: {} },
  identity: UserIdentityProfileRow | null = null,
  recordScope: Record<string, ScopeDimensionSnapshot> = {},
  packageEntries: Record<string, MergedContextEntry> = {},
): SessionContextSlices => {
  const merged = combineMergedContextEntries(
    mergeSystemContextEntries(roles),
    mergeRecordScopeContextEntries(recordScope),
    mergeAppContextEntries(),
    mergeUserAccountContextEntries(account, blob),
    mergeSessionContextEntries(userRows, []),
    mergeProfileContextEntries(profileFieldSettings, profile),
    packageEntries,
    // Identity last so shell keys cannot be overridden by optional profile toggles.
    mergeIdentityContextEntries(account, identity),
  );
  return splitContextByVisibility(merged);
};

async function resolveSessionContext(
  userId: number,
  roles: string[],
): Promise<CachedSessionContext> {
  const orderedRoles = roles;
  const [userRows, profileFieldSettings, profile, account, blob, identity, recordScope, packageEntries] = await Promise.all([
    listUserAttributeRows(userId),
    listActiveProfileFieldSettingRows(),
    getUserProfileContextRow(userId),
    getUserAccountContextRow(userId),
    getSessionContextBlob(),
    getUserIdentityProfileRow(userId),
    resolveScopeDimensionSnapshots(userId),
    runSessionContextPackageProviders({ userId, roles: orderedRoles }),
  ]);

  let effectiveIdentity = identity;
  let clientContextExtras: Record<string, unknown> = {};
  // appendo-package:private-vertical:start
  try {
    const verticalIdentityOverlay = await resolveVerticalMemberShellIdentityOverlay(userId, identity);
    if (verticalIdentityOverlay) {
      effectiveIdentity = verticalIdentityOverlay.identity;
      clientContextExtras = verticalIdentityOverlay.clientContextExtras;
    }
  } catch (error) {
    console.warn('[session] skipped private-vertical member overlay', error);
  }
  // appendo-package:private-vertical:end
  const slices = resolveSessionContextSlices(
    userRows,
    profileFieldSettings,
    profile,
    orderedRoles,
    account,
    blob,
    effectiveIdentity,
    recordScope,
    packageEntries,
  );

  if (Object.keys(clientContextExtras).length > 0) {
    slices.clientContext = {
      ...slices.clientContext,
      ...clientContextExtras,
    };
  }

  return slices;
}

export async function resolveAndCacheSessionContext(
  userId: number,
  roles?: string[],
): Promise<CachedSessionContext> {
  const resolvedRoles = roles ?? await getUserRolesForRequest(userId);
  const context = await resolveSessionContext(userId, resolvedRoles);
  const cachedPayload = stripRoleAttributesFromCachedContext(context);
  await setCachedSessionContext(userId, cachedPayload);
  return hydrateCachedSessionContextWithRoleAttributes(cachedPayload, resolvedRoles);
}

export async function getSessionContextForUser(
  userId: number,
  fallbackRole?: string,
  roles?: string[],
): Promise<CachedSessionContext> {
  const cached = await getCachedSessionContext(userId);
  const verticalMemberId = cached?.clientContext[SESSION_CONTEXT_IDENTITY_META_KEYS.verticalMemberId];
  const verticalSubtitle = cached?.clientContext[SESSION_CONTEXT_IDENTITY_META_KEYS.verticalMemberAccountSubtitle];
  const verticalMemberLinked = Number(verticalMemberId) > 0;
  const verticalSubtitleMissing = verticalMemberLinked
    && (typeof verticalSubtitle !== 'string' || !/^\d{6}$/.test(verticalSubtitle.trim()));

  const resolvedRoles = roles ?? await getUserRolesForRequest(userId, fallbackRole);

  if (
    cached
    && clientContextHasShellIdentity(cached.clientContext)
    && serverContextHasRecordScopeKeys(cached.serverContext)
    && !verticalSubtitleMissing
  ) {
    return hydrateCachedSessionContextWithRoleAttributes(cached, resolvedRoles);
  }

  return resolveAndCacheSessionContext(userId, resolvedRoles);
}

async function previewSessionContext(userId: number): Promise<CachedSessionContext & { roles: string[] }> {
  const roles = await getUserRolesForRequest(userId);
  const context = await resolveSessionContext(userId, roles);
  return { ...context, roles };
}

export async function getAuthContext(
  userId: number,
  fallbackRole?: string,
  includeServer = false,
) {
  const context = await getSessionContextForUser(userId, fallbackRole);

  return {
    body: {
      success: true as const,
      clientContext: context.clientContext,
      ...(includeServer ? { serverContext: context.serverContext } : {}),
    },
  };
}
