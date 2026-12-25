import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * #327 X5 — a file a person stored leaves the server only through `sendUserFile`. A response whose
 * type is a variable is how a stored HTML file becomes a page of this app, so each one outside that
 * file needs a line here that says why its type is not chosen by a user, or what contains it.
 */
const ALLOWED: Record<string, { count: number; reason: string }> = {
  'src/server/app.ts': { count: 1, reason: 'Build output; the type comes from a fixed extension table.' },
  'src/server/utils/sendCompressedCachedBody.ts': { count: 1, reason: 'Server-made JSON, scripts and styles.' },
  'src/server/controllers/aiChatFiles.controller.ts': { count: 1, reason: 'Types from CHAT_FILE_TYPES; nosniff and a sandbox policy. Audio plays in the page.' },
  'src/server/controllers/component-designer.controller.ts': { count: 1, reason: 'Server-made export; always a download.' },
  'src/server/controllers/file-manager.controller.ts': { count: 1, reason: 'Raw preview; nosniff and a sandbox policy.' },
  'src/server/controllers/packageMarket.controller.ts': { count: 1, reason: 'Fixed picture types; nosniff and a sandbox policy.' },
  'src/server/routes/data-export.routes.ts': { count: 1, reason: 'Server-made export; always a download.' },
  'src/server/routes/db-enrichment.routes.ts': { count: 1, reason: 'Server-made export; always a download.' },
  'src/server/routes/documents.routes.ts': { count: 1, reason: 'Always a download; nosniff and a sandbox policy.' },
};

const HELPER = 'src/server/http/sendUserFile.ts';
const VARIABLE_TYPE = [
  /\.(?:setHeader|set|header)\(\s*(['"])content-type\1\s*,(?!\s*['"])/gi,
  /\bres(?:\s*\.\s*status\([^)]*\))?\s*\.\s*(?:type|contentType)\((?!\s*['"])/g,
];

const listSources = (directory: string): string[] => (
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : listSources(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [full] : [];
  })
);

const countVariableTypes = (source: string): number => (
  VARIABLE_TYPE.reduce((total, pattern) => total + [...source.matchAll(pattern)].length, 0)
);

describe('user file responses', () => {
  it('sees a variable Content-Type in each way it can be written', () => {
    expect(countVariableTypes("res.setHeader('Content-Type', file.mimeType)")).toBe(1);
    expect(countVariableTypes("res.set(\n  'content-type',\n  mime,\n)")).toBe(1);
    expect(countVariableTypes('res.type(result.mime)')).toBe(1);
    expect(countVariableTypes("res.setHeader('Content-Type', 'text/plain'); res.type('html')")).toBe(0);
  });

  it('leaves the choice of a stored file\'s type to sendUserFile', () => {
    const found: Record<string, number> = {};
    for (const file of listSources(path.resolve('src/server'))) {
      const relative = path.relative(process.cwd(), file).replace(/\\/g, '/');
      const count = relative === HELPER ? 0 : countVariableTypes(fs.readFileSync(file, 'utf8'));
      if (count > 0) found[relative] = count;
    }
    const expected = Object.fromEntries(Object.entries(ALLOWED).map(([file, { count }]) => [file, count]));
    expect(found, 'Send a stored file with sendUserFile (src/server/http/sendUserFile.ts).').toEqual(expected);
  });
});
