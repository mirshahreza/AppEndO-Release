import { describe, expect, it } from 'vitest';
import type { InstallStateV1 } from '../../../domain/package-domain/types';
import { createPackageInstallStateService } from '../packageInstallState.service';

const state = (status: InstallStateV1['status'], activeVersion: string | null, enabled?: boolean): InstallStateV1 => ({
  schema: 'package-install-state',
  schemaVersion: '1.0.0',
  packageId: 'demo',
  status,
  activeVersion,
  enabled,
  updatedAt: '2026-12-06T00:00:00.000Z',
});

describe('package enable / disable preflight', () => {
  const service = createPackageInstallStateService({ events: { emit: () => undefined } as never });

  it.each(['installing', 'uninstalling'] as const)('reports a %s package as busy, not as not installed', (status) => {
    expect(service.checkEnablePreflight(state(status, '1.0.0'), 'demo')).toMatchObject({ success: false, code: 'busy' });
    expect(service.checkDisablePreflight(state(status, '1.0.0'), 'demo')).toMatchObject({ success: false, code: 'busy' });
  });

  it('reports a package that is not installed as not_found', () => {
    expect(service.checkEnablePreflight(state('not_installed', null), 'demo')).toMatchObject({ code: 'not_found' });
    expect(service.checkDisablePreflight(state('not_installed', null), 'demo')).toMatchObject({ code: 'not_found' });
  });

  it('lets an installed, disabled package be enabled', () => {
    expect(service.checkEnablePreflight(state('installed', '1.0.0', false), 'demo')).toBeNull();
  });
});
