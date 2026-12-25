import { BUILTIN_CULTURE_PACK_IDS } from '../../src/shared/api/contracts/platform/cultures';

/** Every page needs these before it can draw anything; none depends on another one's answer. */
export const FIRST_REQUEST_PATHS = [
  '/api/packages/client-boot-modules',
  '/api/auth/me',
  '/api/boot',
] as const;

/**
 * Inline head script: starts the first API requests while the app code downloads, instead of after it.
 * `src/shared/api/firstRequests.ts` hands the answers to the code that asks for them.
 */
export function firstRequestsScript(): string {
  const cultures = BUILTIN_CULTURE_PACK_IDS.join('|');
  return [
    '(function () {',
    '  try {',
    '    var started = {};',
    '    var start = function (path, cache, priority) {',
    "      started[path] = fetch(path, { credentials: 'include', cache: cache, priority: priority });",
    '      started[path].catch(function () {});',
    '    };',
    `    ${JSON.stringify(FIRST_REQUEST_PATHS)}.forEach(function (path) { start(path, 'no-store', 'high'); });`,
    `    var culture = /^\\/(${cultures})(?:\\/|$)/.exec(location.pathname);`,
    // The largest one: it must not hold back the style sheet that the splash waits for.
    "    if (culture) start('/api/platform/culture-translations/bundle/' + culture[1], 'default', 'low');",
    '    window.__appendoFirstRequests = started;',
    '  } catch (error) {}',
    '})();',
  ].join('\n');
}
