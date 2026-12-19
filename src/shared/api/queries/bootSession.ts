import { useSyncExternalStore } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { queryClient } from '../queryClient';

type BootAuthSnapshot = {
  ready: boolean;
  userId: string;
  roleKey: string;
};

let snapshot: BootAuthSnapshot = { ready: true, userId: 'anon', roleKey: '' };
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) listener();
};

export const bootAuthRoleKey = (roles: readonly string[], role?: string): string => {
  const names = new Set<string>();
  for (const item of roles) {
    const normalized = item.trim().toUpperCase();
    if (normalized) names.add(normalized);
  }
  if (role?.trim()) names.add(role.trim().toUpperCase());
  return [...names].sort().join(',');
};

type BootAuthChangeReason = 'restore' | 'change';

type BootIdentity = { sessionUserId?: number | string; roleKey?: string; anonymous?: boolean };

/** True when a boot payload already belongs to this signed-in user. */
export const bootBelongsToUser = (
  boot: BootIdentity | undefined,
  user: { id: number | string; roles?: readonly string[]; role?: string },
): boolean => {
  if (!boot || boot.anonymous) return false;
  return String(boot.sessionUserId ?? '') === String(user.id)
    && (boot.roleKey ?? '') === bootAuthRoleKey(user.roles ?? [], user.role);
};

/**
 * Session restore keeps a boot that already matches the resolved user.
 * Login, logout, and user switch drop the cache.
 */
export const setBootAuthSnapshot = (
  user: { id: number | string; roles?: readonly string[]; role?: string } | null,
  reason: BootAuthChangeReason = 'restore',
  client: QueryClient = queryClient,
): void => {
  const next: BootAuthSnapshot = user
    ? {
      ready: true,
      userId: String(user.id),
      roleKey: bootAuthRoleKey(user.roles ?? [], user.role),
    }
    : { ready: true, userId: 'anon', roleKey: '' };
  if (
    snapshot.ready === next.ready
    && snapshot.userId === next.userId
    && snapshot.roleKey === next.roleKey
  ) {
    return;
  }
  const cached = readBootForAdopt(client);
  const active = client.getQueryData<BootIdentity>(['boot', 'active']);
  const matches = user != null && bootBelongsToUser(active ?? cached, user);
  snapshot = next;
  if (reason === 'change') {
    // Keep the cached boot payload. Removing it refetches /api/boot and stalls the shell.
  } else if (user && !matches) {
    // An anonymous boot must not stay cached after the session resolves.
    void client.invalidateQueries({ queryKey: ['boot', 'active'] });
  }
  emit();
};

const readBootForAdopt = (client: QueryClient): BootIdentity | undefined => {
  const matches = client.getQueriesData<BootIdentity>({ queryKey: ['boot'] });
  for (const [, data] of matches) {
    if (data && data.anonymous !== true && data.sessionUserId != null) {
      return data;
    }
  }
  return undefined;
};

const resetBootAuthSnapshotForTests = (): void => {
  snapshot = { ready: false, userId: 'anon', roleKey: '' };
  emit();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const snapshotBootAuth = (): BootAuthSnapshot => snapshot;

const useBootAuthSnapshot = (): BootAuthSnapshot => (
  useSyncExternalStore(subscribe, () => snapshot, () => snapshot)
);
