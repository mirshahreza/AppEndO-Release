/**
 * #321 R4 — surfaces EndO never calls, whatever the user's access: they change the platform
 * itself (AI agent, git, files, SQL console, remote shells, install, packages, deploy/release,
 * auth, dev toolbar impersonation, the raw server-function executor). Users, roles and settings are not here: they are `sensitive` operations that need the
 * user's approval (spec decision 1).
 */
const FORBIDDEN_SURFACE_PATTERN = /(^|\/)(ai|agent|git|file-manager|files|sql-console|sql|ssh|rdp|install|auth|login|packages|libraries|deploy|release|culture-translations|dev-toolbar)(\/|$)/i;

/** Signs one person in as another, such as private-vertical's staff `member-portal-login-as`: impersonation. */
const LOGIN_AS_PATTERN = /(^|\/)[a-z0-9-]*login-as(\/|$)/i;

/** Runs any server function by id, bypassing the operation contract. */
const RAW_FUNCTION_EXECUTOR_PATTERN = /(^|\/)core\/server-functions\/execute(\/|$)/i;

/**
 * #203 — the one part of `/api/ai` the chat may call: the user's own reminders and planned work.
 * Every change there still asks the user, and a background run gets 403 from the routes. The rest
 * of `/api/ai` (settings, agents, budgets, permissions, chats, memory) stays forbidden.
 */
const OWN_PLANNED_WORK_PATTERN = /^\/api\/ai\/my-schedules(\/|$)/i;

export const isForbiddenOperationPath = (routePath: string): boolean => (
  (FORBIDDEN_SURFACE_PATTERN.test(routePath.trim()) && !OWN_PLANNED_WORK_PATTERN.test(routePath.trim()))
  || RAW_FUNCTION_EXECUTOR_PATTERN.test(routePath.trim())
  || LOGIN_AS_PATTERN.test(routePath.trim())
);
