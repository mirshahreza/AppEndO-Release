import { describe, expect, it } from 'vitest';

import { getInstallWizardStepIds, isInstallAdminStepEnabled } from '../installWizardStepOrder';

describe('installWizardStepOrder', () => {
  it('disables admin field editing when override existing objects is off', () => {
    expect(isInstallAdminStepEnabled(false)).toBe(false);
    expect(isInstallAdminStepEnabled(false, 'sqlserver')).toBe(false);
  });

  it('enables admin field editing when override existing objects is on', () => {
    expect(isInstallAdminStepEnabled(true)).toBe(true);
  });

  it('enables admin field editing for sqlite even without override', () => {
    expect(isInstallAdminStepEnabled(false, 'sqlite')).toBe(true);
  });

  it('shows every step for a node that stands alone', () => {
    const all = ['welcome', 'capabilities', 'cache', 'database', 'admin', 'email', 'summary'];
    expect(getInstallWizardStepIds('full')).toEqual(all);
    expect(getInstallWizardStepIds('production')).toEqual(all);
  });

  it('leaves the installation steps out for a node that joins another', () => {
    const joining = ['welcome', 'capabilities', 'database', 'summary'];
    expect(getInstallWizardStepIds('service')).toEqual(joining);
    expect(getInstallWizardStepIds('worker')).toEqual(joining);
  });
});
