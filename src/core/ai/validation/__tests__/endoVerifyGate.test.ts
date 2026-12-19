import { describe, expect, it } from 'vitest';
import { applyEndoVerifyGate, ENDO_VERIFY_REQUIRED_RULE_ID } from '../endoVerifyGate';

describe('applyEndoVerifyGate (#201 verify is mandatory)', () => {
  it('blocks a valid proposal whose file drafts were never verified', () => {
    const gated = applyEndoVerifyGate({ ok: true, violations: [] }, true);
    expect(gated.ok).toBe(false);
    expect(gated.violations).toHaveLength(1);
    expect(gated.violations[0]).toMatchObject({ severity: 'error', ruleId: ENDO_VERIFY_REQUIRED_RULE_ID });
  });

  it('leaves a verified proposal alone', () => {
    const validation = { ok: true, violations: [] };
    expect(applyEndoVerifyGate(validation, false)).toBe(validation);
  });

  it('keeps existing violations and adds the gate only once', () => {
    const once = applyEndoVerifyGate({ ok: false, violations: [{ id: 'x', severity: 'warning' as const, message: 'w' }] }, true);
    const twice = applyEndoVerifyGate(once, true);
    expect(twice.violations.map((violation) => violation.id)).toEqual(['x', 'endo-verify-required']);
    expect(twice.ok).toBe(false);
  });
});
