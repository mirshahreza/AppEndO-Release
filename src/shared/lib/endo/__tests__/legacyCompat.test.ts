import { afterEach, describe, expect, it } from 'vitest';
import { readEndoEnv } from '../legacyCompat';

describe('readEndoEnv (#201 AppEndoo compatibility)', () => {
  const keys = ['ENDO_TEST_MODE', 'ENDOP_TEST_MODE', 'APPENDOO_TEST_MODE'] as const;
  const backup: Record<string, string | undefined> = {};

  afterEach(() => {
    for (const key of keys) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  });

  const snapshot = () => {
    for (const key of keys) backup[key] = process.env[key];
    delete process.env.ENDO_TEST_MODE;
    delete process.env.ENDOP_TEST_MODE;
    delete process.env.APPENDOO_TEST_MODE;
  };

  it('reads the new ENDO_ name', () => {
    snapshot();
    process.env.ENDO_TEST_MODE = '1';
    expect(readEndoEnv('ENDO_TEST_MODE')).toBe('1');
  });

  it('falls back to the EndOP-era ENDOP_ name when ENDO_ is unset', () => {
    snapshot();
    process.env.ENDOP_TEST_MODE = '1';
    expect(readEndoEnv('ENDO_TEST_MODE')).toBe('1');
  });

  it('falls back to the AppEndoo APPENDOO_ name when ENDO_ and ENDOP_ are unset', () => {
    snapshot();
    process.env.APPENDOO_TEST_MODE = '1';
    expect(readEndoEnv('ENDO_TEST_MODE')).toBe('1');
  });

  it('lets the new name win over the legacy name', () => {
    snapshot();
    process.env.ENDO_TEST_MODE = '0';
    process.env.APPENDOO_TEST_MODE = '1';
    expect(readEndoEnv('ENDO_TEST_MODE')).toBe('0');
  });
});
