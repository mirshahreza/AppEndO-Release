import { buildAppLink } from '../email/email.service';

/**
 * The full address of what a notification is about, for an email. Null when it has none, or when no
 * public address of the application is known (Settings → General, or APP_URL).
 */
export const notificationLink = (href: string | null | undefined): string | null => {
  const target = href?.trim() ?? '';
  // Only a path of this application: `//host` and other schemes would lead somewhere else.
  if (!/^\/(?![/\\])/.test(target)) return null;
  const link = buildAppLink(target);
  return /^https?:\/\//i.test(link) ? link : null;
};

/** The body, then the address on a line of its own; an address needs no words, so no language either. */
export const notificationEmailText = (input: { body: string; href?: string | null }): string => (
  [input.body, notificationLink(input.href)].filter(Boolean).join('\n\n')
);
