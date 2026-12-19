import { describe, expect, it } from 'vitest';
import {
  PLAN_AUTHORITY_CULTURE_KEY,
  planAuthorityBadgeClassName,
} from '../planAuthorityUx';

describe('planAuthorityUx (#331 P2)', () => {
  it('maps every authority to a culture key', () => {
    const authorities = ['SCAFFOLD', 'INFERRED', 'EVIDENCE_BACKED', 'VALIDATED', 'APPROVED'] as const;
    for (const authority of authorities) {
      expect(PLAN_AUTHORITY_CULTURE_KEY[authority]).toMatch(/^endo\.planAuthority\./);
    }
  });

  it('highlights scaffold/inferred as caution and validated/approved as positive', () => {
    expect(planAuthorityBadgeClassName('SCAFFOLD')).toContain('amber');
    expect(planAuthorityBadgeClassName('VALIDATED')).toContain('emerald');
  });
});