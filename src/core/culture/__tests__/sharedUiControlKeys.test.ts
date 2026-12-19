import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import irBundle from '../../system-extensions/culture-packs/ir/bundle.ts';
import iqBundle from '../../system-extensions/culture-packs/iq/bundle.ts';
import { BUILTIN_TRANSLATION_MASTER_EN } from '../translations/masterEn';

const SHARED_UI_DIR = path.resolve(__dirname, '../../../shared/ui');

/** Literal `ui.controls.*` keys that shared controls pass to the culture runtime. */
const collectSharedUiControlKeys = (dir: string): string[] => {
  const keys = new Set<string>();
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      collectSharedUiControlKeys(full).forEach((key) => keys.add(key));
    } else if (/\.tsx?$/.test(entry.name)) {
      const source = fs.readFileSync(full, 'utf8');
      for (const match of source.matchAll(/['"`](ui\.controls\.[A-Za-z0-9_.]+[A-Za-z0-9_])['"`]/g)) {
        keys.add(match[1]);
      }
    }
  }
  return [...keys].sort();
};

describe('shared UI control culture keys', () => {
  const keys = collectSharedUiControlKeys(SHARED_UI_DIR);

  it('finds the image upload keys (they once went missing from every pack)', () => {
    expect(keys).toContain('ui.controls.imageUpload.chooseTitle');
    expect(keys).toContain('ui.controls.imageUpload.editorTitle');
  });

  it.each([
    ['us', BUILTIN_TRANSLATION_MASTER_EN],
    ['ir', irBundle],
    ['iq', iqBundle],
  ] as const)('ships every shared UI control key in the %s pack', (_packId, bundle) => {
    expect(keys.filter((key) => !bundle[key])).toEqual([]);
  });
});
