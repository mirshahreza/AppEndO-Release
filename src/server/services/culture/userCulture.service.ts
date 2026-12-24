import { resolveRunCultureContext, type RunCultureContext } from '../../../core/ai/agent/runCultureContext';
import { getEnabledCulturePackIds } from '../../../core/culture/CultureRegistry';
import { logger } from '../../../core/logging/Logger';
import { BUILTIN_USER_ATTRIBUTE_KEYS } from '../../../shared/api/contracts/attributes/builtInAttributes';
import { ensureBuiltinUserJsonAttribute } from '../../domain/attributes/settingsAttributesRepository';
import { listUserAttributeRows, upsertUserAttributeValue } from '../../domain/attributes/valueRepository';
import { parseStoredAttributeValue, serializeAttributeValue } from '../attributes/valueValidation';

/**
 * #203 — the culture a user last used the application in, so that what the platform writes to them
 * while no page is open (notifications of background work) is in their language. Kept as the
 * system-managed user attribute `last_culture`; without one, the application's default culture.
 */

const REWRITE_AFTER_MS = 60_000;
const REMEMBERED_MAX = 5_000;
const remembered = new Map<number, { cultureId: string; at: number }>();

export const resetRememberedCulturesForTests = (): void => remembered.clear();

const readCultureId = async (userId: number): Promise<string | undefined> => {
  const row = (await listUserAttributeRows(userId)).find((entry) => entry.key === BUILTIN_USER_ATTRIBUTE_KEYS.lastCulture);
  const value = row ? parseStoredAttributeValue(row.value_text) : null;
  return typeof value === 'string' && value ? value : undefined;
};

/** Keeps the culture; never throws, and writes only when it changed. Two open pages do not write in turns: at most once a minute. */
export const rememberUserCulture = async (userId: number, cultureId: unknown): Promise<void> => {
  if (typeof cultureId !== 'string' || !getEnabledCulturePackIds().includes(cultureId)) return;
  const known = remembered.get(userId);
  if (known && (known.cultureId === cultureId || Date.now() - known.at < REWRITE_AFTER_MS)) return;
  if (remembered.size >= REMEMBERED_MAX) remembered.clear();
  remembered.set(userId, { cultureId, at: Date.now() });
  try {
    if (await readCultureId(userId) === cultureId) return;
    const definitionId = await ensureBuiltinUserJsonAttribute(BUILTIN_USER_ATTRIBUTE_KEYS.lastCulture, 'Last Culture', userId);
    await upsertUserAttributeValue(definitionId, userId, serializeAttributeValue(cultureId), userId);
  } catch (error) {
    remembered.delete(userId);
    logger.warn('UserCulture', 'The culture of a user was not kept', { userId, error });
  }
};

/** The culture in the address of the page a request came from (`/ir/...`); none when the address has no culture. */
export const cultureIdOfReferer = (referer: unknown): string | undefined => {
  if (typeof referer !== 'string') return undefined;
  try {
    const first = new URL(referer).pathname.split('/')[1] ?? '';
    return getEnabledCulturePackIds().includes(first) ? first : undefined;
  } catch {
    return undefined;
  }
};

/** Language, calendar and time zone to write to a user in, when no page is open. */
export const userCultureContext = async (userId: number, over: { timeZone?: string } = {}): Promise<RunCultureContext> => {
  const cultureId = await readCultureId(userId).catch(() => undefined);
  return resolveRunCultureContext({ ...over, ...(cultureId ? { cultureId } : {}) });
};
