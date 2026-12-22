import {
  findAuthUserByEmail,
  findAuthUserById,
  findAuthUserByUsername,
  findUserWorkflowSummary,
} from './userRepository';
import { getUserProfileAvatarXs } from './userProfileRepository';

/**
 * Narrow share-invite lookup for trusted package server modules.
 * Packages must not import the full user repository (#206).
 */
export type UsernameLookupResult = {
  userId: number;
  username: string;
  displayName: string;
  accessKey: string;
  avatar: string | null;
};

export const shareAccessKeyForUser = (input: {
  userId: number;
  email?: string | null;
}): string => {
  const email = input.email?.trim();
  return email || String(input.userId);
};

const avatarDataUrl = async (userId: number): Promise<string | null> => {
  try {
    const avatar = await getUserProfileAvatarXs(userId);
    if (!avatar) {
      return null;
    }
    const body = Buffer.isBuffer(avatar.body) ? avatar.body : Buffer.from(avatar.body);
    return `data:${avatar.mime || 'image/jpeg'};base64,${body.toString('base64')}`;
  } catch {
    return null;
  }
};

const toLookupResult = async (user: {
  id: number;
  username: string;
  email?: string | null;
}): Promise<UsernameLookupResult> => {
  const summary = await findUserWorkflowSummary(user.id);
  return {
    userId: user.id,
    username: user.username,
    displayName: summary?.displayName ?? user.username,
    accessKey: shareAccessKeyForUser({ userId: user.id, email: user.email }),
    avatar: await avatarDataUrl(user.id),
  };
};

export async function lookupUserByUsername(username: string): Promise<UsernameLookupResult | null> {
  const trimmed = username.trim();
  if (!trimmed) {
    return null;
  }
  const user = await findAuthUserByUsername(trimmed);
  return user ? toLookupResult(user) : null;
}

/** Resolve a stored share key (email, or numeric user id when there is no email). */
export async function lookupUserByAccessKey(key: string): Promise<UsernameLookupResult | null> {
  const trimmed = key.trim();
  if (!trimmed) {
    return null;
  }
  const byEmail = trimmed.includes('@') ? await findAuthUserByEmail(trimmed) : undefined;
  const numericId = Number(trimmed);
  const byId = !byEmail && Number.isFinite(numericId) && numericId > 0
    ? await findAuthUserById(numericId)
    : undefined;
  const user = byEmail ?? byId;
  return user ? toLookupResult(user) : null;
}

export async function lookupUsersByAccessKeys(keys: readonly string[]): Promise<UsernameLookupResult[]> {
  const found = await Promise.all(keys.map((key) => lookupUserByAccessKey(key)));
  return found.filter((item): item is UsernameLookupResult => Boolean(item));
}
