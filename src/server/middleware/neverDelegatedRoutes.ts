/**
 * #327 A2 — an ADMIN can hand a guarded function to a custom role or a user through its access list
 * (Access Assistant, Server Functions). These routes are the exception: they decide who has access,
 * hold secrets, or run and store code, so whoever reaches one can take everything else. An access
 * list can narrow them, never open them to anyone outside ADMIN and DEVELOPER.
 */
const NEVER_DELEGATED: readonly { methods?: readonly string[]; path: RegExp }[] = [
  { path: /^\/api\/settings(\/|$)/ },
  { path: /^\/api\/file-manager(\/|$)/ },
  { path: /^\/api\/functions(\/|$)/ },
  { path: /^\/api\/sql-console(\/|$)/ },
  { path: /^\/api\/http-connections(\/|$)/ },
  { path: /^\/api\/cache\/settings(\/|$)/ },
  { path: /^\/api\/api-catalog(\/(?!user(\/|$))|$)/ },
  { methods: ['PUT'], path: /^\/api\/users\/[^/]+\/roles$/ },
];

/** `pathname` without query string or trailing slash. */
export const isNeverDelegatedRoute = (method: string, pathname: string): boolean => {
  const verb = method.toUpperCase();
  const lower = pathname.toLowerCase();
  return NEVER_DELEGATED.some(({ methods, path }) => (!methods || methods.includes(verb)) && path.test(lower));
};
