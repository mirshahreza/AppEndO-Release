import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTONOMY_TIER,
  isAutoApplyAllowedForTier,
  resolveAutonomyAccessForRoles,
  resolveAutonomyTierForRoles,
} from '../autonomyTier';

describe('#31 autonomy tier', () => {
  it('starts every run at CO_PILOT unless the chat asks for another tier', () => {
    expect(DEFAULT_AUTONOMY_TIER).toBe('CO_PILOT');
    expect(resolveAutonomyTierForRoles(['DEVELOPER'])).toBe('CO_PILOT');
    expect(resolveAutonomyTierForRoles([])).toBe('CO_PILOT');
  });

  it('uses the tier chosen in the chat when the roles allow it', () => {
    expect(resolveAutonomyTierForRoles(['DEVELOPER'], 'AUTOPILOT')).toBe('AUTOPILOT');
    expect(resolveAutonomyTierForRoles(['DEVELOPER'], 'ADVISOR_ONLY')).toBe('ADVISOR_ONLY');
  });

  it('offers every tier to a role with no ceiling, CO_PILOT first', () => {
    expect(resolveAutonomyAccessForRoles(['DEVELOPER'])).toEqual({
      defaultTier: 'CO_PILOT',
      allowedTiers: ['ADVISOR_ONLY', 'CO_PILOT', 'AUTOPILOT'],
    });
  });

  it('caps the chosen tier at the most restrictive role ceiling', () => {
    const ceilings = { JUNIOR: 'ADVISOR_ONLY', REVIEWER: 'CO_PILOT' } as const;
    expect(resolveAutonomyTierForRoles(['REVIEWER'], 'AUTOPILOT', ceilings)).toBe('CO_PILOT');
    expect(resolveAutonomyTierForRoles(['REVIEWER', 'JUNIOR'], undefined, ceilings)).toBe('ADVISOR_ONLY');
    expect(resolveAutonomyAccessForRoles(['JUNIOR'], ceilings)).toEqual({ defaultTier: 'ADVISOR_ONLY', allowedTiers: ['ADVISOR_ONLY'] });
    expect(resolveAutonomyAccessForRoles(['REVIEWER'], ceilings).allowedTiers).toEqual(['ADVISOR_ONLY', 'CO_PILOT']);
  });

  it('only AUTOPILOT allows unattended apply — ADVISOR_ONLY and CO_PILOT both require human confirmation', () => {
    expect(isAutoApplyAllowedForTier('AUTOPILOT')).toBe(true);
    expect(isAutoApplyAllowedForTier('CO_PILOT')).toBe(false);
    expect(isAutoApplyAllowedForTier('ADVISOR_ONLY')).toBe(false);
  });
});
