const STORAGE_KEY = 'appendo.auth.redirects';
const WINDOW_MS = 5_000;

const readStamps = (): number[] => {
  if (typeof sessionStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'number') : [];
  } catch {
    return [];
  }
};

/** More than two auth redirects inside five seconds means the login page and the app are bouncing. */
export function noteAuthRedirect(now = Date.now()): 'ok' | 'blocked' {
  const recent = readStamps().filter((stamp) => now - stamp < WINDOW_MS);
  recent.push(now);
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(recent));
  }
  return recent.length > 2 ? 'blocked' : 'ok';
}

export function resetAuthRedirectGuardForTests(): void {
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem(STORAGE_KEY);
  }
}

type PostLoginRouteDecision =
  | { action: 'wait' }
  | { action: 'stay'; reason: 'no-session' | 'mounts-pending' | 'redirect-loop' }
  | { action: 'go'; to: string };

/**
 * Leave the login page only after /api/auth/me and a boot payload that actually has mounts.
 * A refresh still in flight is a wait, not a redirect.
 */
export function decidePostLoginRoute(input: {
  meConfirmed: boolean;
  bootFetching: boolean;
  mountCount: number;
  destination: string;
  now?: number;
}): PostLoginRouteDecision {
  if (!input.meConfirmed) {
    return { action: 'stay', reason: 'no-session' };
  }
  if (input.bootFetching || input.mountCount <= 0) {
    return input.bootFetching
      ? { action: 'wait' }
      : { action: 'stay', reason: 'mounts-pending' };
  }
  if (noteAuthRedirect(input.now) === 'blocked') {
    return { action: 'stay', reason: 'redirect-loop' };
  }
  return { action: 'go', to: input.destination };
}
