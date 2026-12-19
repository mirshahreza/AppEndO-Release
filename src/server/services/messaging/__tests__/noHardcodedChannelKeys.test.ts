import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard for #83 (`messaging-channels.automatic-defaults`): production code never names a channel
 * instance by a literal dispatch key such as 'EMAIL:platform' or 'HTTP:k3h9x0pa'. Automatic sends
 * use the defaults in Settings → Messaging channels; a key is built with `messagingChannelKey`.
 * Comments may show example keys; test files are skipped.
 */
const SRC_ROOT = path.resolve(process.cwd(), 'src');
const KEY_LITERAL = /(['"`])(?:IN_APP|EMAIL|PUSH|HTTP):(?:platform|[a-z0-9]{8})\1/;

const sourceFiles = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const full = path.join(dir, name);
  if (statSync(full).isDirectory()) {
    return name === '__tests__' || name === 'node_modules' ? [] : sourceFiles(full);
  }
  return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
});

/** Drops line and block comments so example keys in docs comments do not count. */
const withoutComments = (code: string): string => code
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

describe('messaging channel keys', () => {
  it('no production source hardcodes a channel instance key', () => {
    const offenders = sourceFiles(SRC_ROOT)
      .filter((file) => KEY_LITERAL.test(withoutComments(readFileSync(file, 'utf8'))))
      .map((file) => path.relative(SRC_ROOT, file).replaceAll('\\', '/'));
    expect(offenders).toEqual([]);
  });

  it('the pattern catches a literal key and skips comments', () => {
    expect(KEY_LITERAL.test(withoutComments("send({ channel: 'EMAIL:platform' });"))).toBe(true);
    expect(KEY_LITERAL.test(withoutComments("const k = `HTTP:abcd1234`;"))).toBe(true);
    expect(KEY_LITERAL.test(withoutComments('/** e.g. `EMAIL:k3h9x0pa` */\n// or `PUSH:platform`'))).toBe(false);
  });
});
