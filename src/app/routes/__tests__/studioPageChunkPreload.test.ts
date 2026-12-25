// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const loaded = vi.hoisted(() => ({ users: 0, logs: 0 }));
vi.mock('../../../widgets/users/UsersPage', () => { loaded.users += 1; return {}; });
vi.mock('../../../features/logs/LogsPage', () => { loaded.logs += 1; return {}; });

import { dismissAppBootSplash } from '../../../components/dismissAppBootSplash';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';
import { preloadStudioPageChunk, scheduleIdleStudioPageWarmup } from '../studioPageChunkPreload';

const config = {
  pageModules: [
    { pageKey: 'users', enabled: true, loaderRef: 'core:Users', loaderKind: 'core' },
    { pageKey: 'logs', enabled: true, loaderRef: 'core:Logs', loaderKind: 'core' },
  ],
} as unknown as PlatformRuntimeConfig;

describe('studio page preload', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('fetches the requested page without waiting for an idle moment', async () => {
    const idle = vi.fn();
    vi.stubGlobal('requestIdleCallback', idle);
    preloadStudioPageChunk(config, 'v1', 'users');
    await vi.waitFor(() => expect(loaded.users).toBe(1));
    expect(idle).not.toHaveBeenCalled();
  });

  it('warms the likely next pages only after the boot splash has gone', () => {
    document.body.innerHTML = '<div id="app-boot-splash"></div>';
    const idle = vi.fn();
    vi.stubGlobal('requestIdleCallback', idle);
    scheduleIdleStudioPageWarmup(config, 'v1', 'users', ['logs']);
    expect(idle).not.toHaveBeenCalled();
    dismissAppBootSplash();
    expect(idle).toHaveBeenCalledTimes(1);
  });
});
