import { describe, expect, it } from 'vitest';
import type { InstallStatusResponse } from '../../../shared/api/contracts/install/types';
import { createInstallExecutionStepsWithSkips, resolveInstallExecutionSkipFlags } from '../installExecutionSteps';

const baseStatus = (): InstallStatusResponse => ({
  success: true,
  apiVersion: 2,
  install: {
    pending: true,
    completed: false,
  },
});

describe('resolveInstallExecutionSkipFlags', () => {
  it('skips database and schema when the control plane is already initialized', () => {
    const skip = resolveInstallExecutionSkipFlags({
      ...baseStatus(),
      install: {
        pending: true,
        completed: false,
        capabilities: ['service'],
        nodeName: 'service-1',
        databaseInitialized: true,
      },
    }, ['service']);

    expect(skip.database).toBe(true);
    expect(skip.schema).toBe(true);
    expect(skip.cache).toBe(false);
    expect(skip.admin).toBe(false);
  });

  it('skips email when outbound mail is already configured', () => {
    const skip = resolveInstallExecutionSkipFlags({
      ...baseStatus(),
      install: {
        pending: true,
        completed: false,
        emailConfigured: true,
      },
      defaultCache: { driver: 'memory' },
    }, ['service', 'platform', 'worker']);

    expect(skip.cache).toBe(true);
    expect(skip.email).toBe(true);
  });

  it('saves the node type again and prepares the database when the type changed from joining to standing alone', () => {
    const skip = resolveInstallExecutionSkipFlags({
      ...baseStatus(),
      install: {
        pending: true,
        completed: false,
        capabilities: ['service'],
        nodeName: 'service-1',
        databaseInitialized: true,
      },
    }, ['service', 'platform', 'worker']);

    expect(skip.capabilities).toBe(false);
    expect(skip.database).toBe(false);
    expect(skip.schema).toBe(false);
  });

  it('only connects a joining node', () => {
    const skip = resolveInstallExecutionSkipFlags(baseStatus(), ['worker']);
    expect(createInstallExecutionStepsWithSkips(skip, (key) => key, true).map((step) => step.id))
      .toEqual(['capabilities', 'database', 'complete']);
  });
});
