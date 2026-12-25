import crypto from 'node:crypto';

export { escapeHtml } from '../../shared/lib/escapeHtml';

/** JSON for an inline <script>: `<` is escaped so a string can never close the tag. */
export const toInlineScriptJson = (value: unknown): string => (
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
);

export const createCspNonce = (): string => crypto.randomBytes(16).toString('base64');

/** Policy for a small server-written page whose only script is the one that carries `nonce`. */
export const buildNoncePageCsp = (nonce: string): string => [
  "default-src 'none'",
  `script-src 'nonce-${nonce}'`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
