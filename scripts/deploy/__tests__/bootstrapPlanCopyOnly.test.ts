import { describe, expect, it } from 'vitest';
import { isDeployCopyOnlyMode } from '../bootstrapPlan';

describe('isDeployCopyOnlyMode', () => {
  it('is false when unset', () => {
    expect(isDeployCopyOnlyMode({})).toBe(false);
  });

  it('accepts common truthy values', () => {
    expect(isDeployCopyOnlyMode({ APPENDO_DEPLOY_COPY_ONLY: '1' })).toBe(true);
    expect(isDeployCopyOnlyMode({ APPENDO_DEPLOY_COPY_ONLY: 'true' })).toBe(true);
    expect(isDeployCopyOnlyMode({ APPENDO_DEPLOY_COPY_ONLY: 'yes' })).toBe(true);
  });
});