import { coreOperation } from '../services/api-catalog/coreOperation';
import type { OperationDefinition } from '../services/api-catalog/operationRegistry';

/** #290 — description contract of package-market.routes.ts. The chat suggests; only an admin installs, in the panel. */
export const PACKAGE_MARKET_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.packageMarket.suggest', {
    routes: [{ method: 'GET', path: '/api/package-market/suggestions' }],
    summary: 'Lists the public packages of the AppEndO market, best match for a need first (admins).',
    purpose: 'Answer "is there a package for managing website content", "what can I install", or suggest a ready package before building one. It only reads: to install, give the user the link in href; the admin reviews and installs there.',
    input: {
      type: 'object',
      properties: {
        need: { type: 'string', description: 'What the user wants to do, in their own words or a few key words, such as "website news and articles". Left out: every package.', maxLength: 300 },
      },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'packages[].id', description: 'Package id.' },
        { name: 'packages[].name', description: 'Name in en, fa and ar; use the language of the user.' },
        { name: 'packages[].summary', description: 'What it does, in one line, in en, fa and ar.' },
        { name: 'packages[].category', description: 'content, organization, data or developer.' },
        { name: 'packages[].version', description: 'The version on offer.' },
        { name: 'packages[].state', description: 'available (can be installed), update (installed, a newer version exists), installed (up to date) or blocked (this platform cannot install it yet).' },
        { name: 'packages[].href', description: 'Page of the package in the panel, where the admin reads about it and installs it.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
];
