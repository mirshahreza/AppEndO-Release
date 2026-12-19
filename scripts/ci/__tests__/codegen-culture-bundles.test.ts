import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUILTIN_TRANSLATION_MASTER_EN } from '../../../src/core/culture/translations/masterEn';
import irBundle from '../../../src/core/system-extensions/culture-packs/ir/bundle.ts';
import iqBundle from '../../../src/core/system-extensions/culture-packs/iq/bundle.ts';
import {
  CULTURE_PACK_IDS,
  culturePackBundlePath,
  culturePackKeyOrder,
  generateCulturePackBundleSource,
} from '../../codegen-culture-bundles';

const FEEDBACK_KEYS_KEPT_IN_BUNDLE = [
  'feedback.field.priority',
  'feedback.inbox.column.submitter',
  'feedback.priority.critical',
  'feedback.priority.high',
  'feedback.priority.low',
  'feedback.priority.normal',
] as const;

describe('codegen:culture-bundles', () => {
  it('is a no-op on the current packs (idempotent, including the ir/iq feedback keys)', () => {
    for (const packId of CULTURE_PACK_IDS) {
      // A Windows checkout made before .gitattributes may hold CRLF; git still sees no change.
      const current = fs.readFileSync(culturePackBundlePath(packId), 'utf8').replace(/\r\n/g, '\n');
      expect(generateCulturePackBundleSource(packId), packId).toBe(current);
    }
  });

  it('keeps the six ir and six iq feedback translations instead of falling back to English', () => {
    const ir = generateCulturePackBundleSource('ir');
    const iq = generateCulturePackBundleSource('iq');

    for (const key of FEEDBACK_KEYS_KEPT_IN_BUNDLE) {
      const english = BUILTIN_TRANSLATION_MASTER_EN[key];
      expect(irBundle[key], key).toBeTruthy();
      expect(iqBundle[key], key).toBeTruthy();
      expect(irBundle[key], key).not.toBe(english);
      expect(iqBundle[key], key).not.toBe(english);
      expect(ir).toContain(`'${key}': ${JSON.stringify(irBundle[key])},`);
      expect(iq).toContain(`'${key}': ${JSON.stringify(iqBundle[key])},`);
      expect(ir).not.toContain(`'${key}': ${JSON.stringify(english)},`);
      expect(iq).not.toContain(`'${key}': ${JSON.stringify(english)},`);
    }
  });

  it('keeps existing key order and appends new master keys', () => {
    expect(culturePackKeyOrder(['b', 'a'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c']);
  });
});
