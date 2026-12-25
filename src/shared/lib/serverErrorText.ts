import type { TranslationFn } from '../../core/culture/TranslationRuntime';

/** The server's reason in the user's language when it names one, otherwise its own words. */
export const serverErrorText = (data: unknown, t: TranslationFn): string => {
  const { error, errorKey } = (data ?? {}) as { error?: unknown; errorKey?: unknown };
  if (typeof errorKey === 'string' && errorKey) return t(errorKey);
  return typeof error === 'string' ? error : '';
};
