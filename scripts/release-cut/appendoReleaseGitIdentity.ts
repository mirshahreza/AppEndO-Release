/**
 * Author identity for commits and annotated tags created in the AppEndO-Release
 * clone only. Does not change git config in the private monorepo.
 */
export const DEFAULT_APPENDO_RELEASE_GIT_NAME = 'mirshahreza';
export const DEFAULT_APPENDO_RELEASE_GIT_EMAIL = 'mirshahreza@users.noreply.github.com';

export type AppEndOReleaseGitIdentity = { name: string; email: string };

export function resolveAppEndOReleaseGitIdentity(
  env: NodeJS.ProcessEnv = process.env,
): AppEndOReleaseGitIdentity {
  const name = env.APPENDO_RELEASE_GIT_NAME?.trim() || DEFAULT_APPENDO_RELEASE_GIT_NAME;
  const email = env.APPENDO_RELEASE_GIT_EMAIL?.trim() || DEFAULT_APPENDO_RELEASE_GIT_EMAIL;
  return { name, email };
}

export function appendoReleaseGitEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const identity = resolveAppEndOReleaseGitIdentity(base);
  return {
    ...base,
    GIT_AUTHOR_NAME: identity.name,
    GIT_AUTHOR_EMAIL: identity.email,
    GIT_COMMITTER_NAME: identity.name,
    GIT_COMMITTER_EMAIL: identity.email,
    GIT_TERMINAL_PROMPT: '0',
  };
}
