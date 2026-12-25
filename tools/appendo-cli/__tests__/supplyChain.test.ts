import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { readAudit, readSignatures, supplyChainSteps } from '../src/supplyChain';

const out = (value: unknown, code = 0) => ({ code, stdout: typeof value === 'string' ? value : JSON.stringify(value), stderr: '' });
const audit = (counts: Record<string, number>) => out({ metadata: { vulnerabilities: counts } }, 1);

describe('production dependency checks of appendo check', () => {
  it('fails for a high or critical vulnerability only', () => {
    expect(readAudit(audit({ high: 1, critical: 0 })).ok).toBe(false);
    expect(readAudit(audit({ high: 0, critical: 2 })).ok).toBe(false);
    expect(readAudit(audit({ moderate: 3, low: 1, high: 0, critical: 0 })).ok).toBe(true);
  });

  it('fails for a wrong registry signature and warns about a missing one', () => {
    expect(readSignatures(out({ invalid: [{ name: 'x', version: '1.0.0' }], missing: [] }, 1))).toMatchObject({ ok: false, note: expect.stringContaining('x@1.0.0') });
    expect(readSignatures(out({ invalid: [], missing: [{}] }))).toMatchObject({ ok: true, note: expect.stringContaining('WARNING') });
  });

  it('says so when the registry cannot be reached, and does not fail', () => {
    for (const result of [readAudit(out({ error: { code: 'ENOTFOUND' } }, 1)), readSignatures(out('', 1))]) {
      expect(result).toMatchObject({ ok: true, note: expect.stringContaining('not checked') });
    }
  });

  it('keeps the SBOM of the commit', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-sbom-'));
    const steps = supplyChainSteps('.', 'abc123', (args) => (args[0] === 'sbom' ? out({ bomFormat: 'CycloneDX' }) : audit({ high: 0 })), { APPENDO_HOME: home });
    expect(steps.map((s) => s.name)).toEqual(['npm audit', 'npm signatures', 'sbom']);
    expect(fs.readFileSync(path.join(home, 'sbom', 'abc123.cdx.json'), 'utf8')).toContain('CycloneDX');
    fs.rmSync(home, { recursive: true, force: true });
  });
});
