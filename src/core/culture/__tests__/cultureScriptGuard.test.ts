import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import usBundle from '../../system-extensions/culture-packs/us/bundle.ts';
import irBundle from '../../system-extensions/culture-packs/ir/bundle.ts';
import iqBundle from '../../system-extensions/culture-packs/iq/bundle.ts';

/**
 * Each culture shows only its own language (issue #312):
 * - us (English): no Arabic-script letters at all.
 * - ir (Persian): no Arabic-only letters ي ك ة (Persian uses ی ک).
 * - iq (Arabic): no Persian-only letters پ چ ژ گ ی ک.
 * Checked on the base culture packs and on every product overlay (`<product>.<culture>.json`).
 * Proper names that must keep their own spelling go in ALLOWED with a reason.
 */
const FORBIDDEN: Record<'us' | 'ir' | 'iq', RegExp> = {
  us: /[؀-ۿ]/,
  ir: /[يكة]/,
  iq: /[پچژگیک]/,
};

const ALLOWED: Record<string, string> = {
  'iq:apiCatalog.catalogs.private-vertical.title': 'Brand title هويتي keeps its Arabic spelling in the iq culture.',
  'iq:apiCatalog.ops.vertical.businessRules.docs.title': 'Product name in Arabic business-rules copy.',
  'iq:apiCatalog.ops.vertical.businessRules.docs.examples': 'Product name in Arabic business-rules examples.',
};

/** Base culture packs by id (an ALLOWED source of `us` / `ir` / `iq` is a base pack, not an overlay). */
const BASE_PACKS: Record<string, Record<string, string>> = {
  us: usBundle as Record<string, string>,
  ir: irBundle as Record<string, string>,
  iq: iqBundle as Record<string, string>,
};

const OVERLAYS_DIR = path.resolve(__dirname, '../../system-extensions/culture-packs/overlays');

function flatten(value: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (typeof value === 'string') {
    out[prefix] = value;
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
}

function violations(source: string, culture: keyof typeof FORBIDDEN, texts: Record<string, string>): string[] {
  return Object.entries(texts)
    .filter(([key, text]) => FORBIDDEN[culture].test(text) && !ALLOWED[`${source}:${key}`])
    .map(([key, text]) => `${source} ${key}: ${text.slice(0, 80)}`);
}

describe('culture script guard (one language per culture)', () => {
  it('base culture packs use only their own script', () => {
    expect([
      ...violations('us', 'us', usBundle as Record<string, string>),
      ...violations('ir', 'ir', irBundle as Record<string, string>),
      ...violations('iq', 'iq', iqBundle as Record<string, string>),
    ]).toEqual([]);
  });

  it('product culture overlays use only their culture script', () => {
    const problems: string[] = [];
    for (const file of fs.readdirSync(OVERLAYS_DIR).filter((name) => name.endsWith('.json'))) {
      const match = /^(.+)\.(us|ir|iq)\.json$/.exec(file);
      if (!match) continue;
      const texts = flatten(JSON.parse(fs.readFileSync(path.join(OVERLAYS_DIR, file), 'utf8')));
      problems.push(...violations(`${match[1]}.${match[2]}`, match[2] as keyof typeof FORBIDDEN, texts));
    }
    expect(problems).toEqual([]);
  });

  it('every allowlist entry still matches a real string (no stale allowances)', () => {
    for (const entry of Object.keys(ALLOWED)) {
      const [source, key] = entry.split(':');
      const basePack = BASE_PACKS[source];
      const texts = basePack ?? flatten(JSON.parse(fs.readFileSync(path.join(OVERLAYS_DIR, `${source}.json`), 'utf8')));
      expect(texts[key], entry).toBeTruthy();
    }
  });
});
