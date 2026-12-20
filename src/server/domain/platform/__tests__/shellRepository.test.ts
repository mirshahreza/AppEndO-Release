import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../../../../core/platform-registry/PlatformRegistryFileStore', () => ({
  deleteShellFile: vi.fn(),
  listShellFiles: vi.fn(() => []),
  readShellFile: vi.fn(),
  touchPlatformRegistryIndex: vi.fn(),
  withPlatformRegistryLock: <T,>(fn: () => T) => fn(),
  writeShellFile: vi.fn(),
}));

import { readShellFile, writeShellFile } from '../../../../core/platform-registry/PlatformRegistryFileStore';
import { updatePlatformShell } from '../shellRepository';

describe('updatePlatformShell auth patch', () => {
  const current = {
    shellKey: 'my-portal',
    name: 'My Portal',
    entry: 'designer:portal-layouts/my-portal',
    surface: 'studio',
    enabled: true,
    entryMode: 'shell' as const,
    redirectToSegment: null,
    redirectToCulture: null,
    navigationRef: 'my-portal',
    auth: {
      accessMode: 'authenticated' as const,
      allowRoles: [] as string[],
      allowUsers: [] as string[],
      denyRoles: [] as string[],
      denyUsers: [] as string[],
    },
    source: 'experience-manifest',
  };

  beforeEach(() => {
    vi.mocked(readShellFile).mockReturnValue({ ...current });
    vi.mocked(writeShellFile).mockClear();
  });

  it('writes null auth when the operator chooses public access', async () => {
    await updatePlatformShell(
      'my-portal',
      {
        name: current.name,
        entry: current.entry,
        surface: current.surface,
        enabled: current.enabled,
        entryMode: 'shell',
        auth: null,
      },
      { userId: 1, username: 'admin' },
    );

    expect(writeShellFile).toHaveBeenCalledWith(expect.objectContaining({ auth: null }));
  });

  it('keeps the current auth when the patch omits the field', async () => {
    await updatePlatformShell(
      'my-portal',
      {
        name: 'Renamed',
        entry: current.entry,
        surface: current.surface,
        enabled: current.enabled,
        entryMode: 'shell',
      },
      { userId: 1, username: 'admin' },
    );

    expect(writeShellFile).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Renamed',
      auth: current.auth,
    }));
  });
});

describe('updatePlatformShell allowedCultures', () => {
  const current = {
    shellKey: 'private-vertical',
    name: 'private-vertical',
    entry: 'designer:portal-layouts/studio-shell',
    surface: 'studio',
    enabled: true,
    entryMode: 'shell' as const,
    redirectToSegment: null,
    redirectToCulture: null,
    navigationRef: 'private-vertical',
    allowedCultures: ['us', 'iq'],
    source: 'experience-manifest',
  };

  const baseInput = {
    name: current.name,
    entry: current.entry,
    surface: current.surface,
    enabled: current.enabled,
  };

  beforeEach(() => {
    vi.mocked(readShellFile).mockReturnValue({ ...current });
    vi.mocked(writeShellFile).mockClear();
  });

  it('keeps the stored list when the patch omits the field', async () => {
    await updatePlatformShell('private-vertical', { ...baseInput, entryMode: 'shell' }, { userId: 1, username: 'admin' });
    expect(writeShellFile).toHaveBeenCalledWith(expect.objectContaining({ allowedCultures: ['us', 'iq'] }));
  });

  it('normalizes a new list and clears it with an empty one', async () => {
    await updatePlatformShell(
      'private-vertical',
      { ...baseInput, entryMode: 'shell', allowedCultures: [' IQ ', 'iq'] },
      { userId: 1, username: 'admin' },
    );
    expect(writeShellFile).toHaveBeenLastCalledWith(expect.objectContaining({ allowedCultures: ['iq'] }));

    await updatePlatformShell(
      'private-vertical',
      { ...baseInput, entryMode: 'shell', allowedCultures: [] },
      { userId: 1, username: 'admin' },
    );
    expect(writeShellFile).toHaveBeenLastCalledWith(expect.objectContaining({ allowedCultures: null }));
  });

  it('drops the list for redirect portals', async () => {
    await updatePlatformShell(
      'private-vertical',
      { ...baseInput, entryMode: 'redirect', redirectToSegment: 'studio', redirectToCulture: 'us' },
      { userId: 1, username: 'admin' },
    );
    expect(writeShellFile).toHaveBeenCalledWith(expect.objectContaining({ allowedCultures: null }));
  });
});

describe('updatePlatformShell defaultCulture', () => {
  const current = {
    shellKey: 'private-vertical',
    name: 'private-vertical',
    entry: 'designer:portal-layouts/studio-shell',
    surface: 'studio',
    enabled: true,
    entryMode: 'shell' as const,
    redirectToSegment: null,
    redirectToCulture: null,
    navigationRef: 'private-vertical',
    allowedCultures: ['us', 'iq'],
    defaultCulture: 'iq',
    source: 'experience-manifest',
  };

  const baseInput = {
    name: current.name,
    entry: current.entry,
    surface: current.surface,
    enabled: current.enabled,
    entryMode: 'shell' as const,
  };
  const actor = { userId: 1, username: 'admin' };

  beforeEach(() => {
    vi.mocked(readShellFile).mockReturnValue({ ...current });
    vi.mocked(writeShellFile).mockClear();
  });

  it('keeps the stored default when the patch omits it', async () => {
    await updatePlatformShell('private-vertical', baseInput, actor);
    expect(writeShellFile).toHaveBeenCalledWith(expect.objectContaining({ defaultCulture: 'iq' }));
  });

  it('normalizes a new default and clears it with null', async () => {
    await updatePlatformShell('private-vertical', { ...baseInput, defaultCulture: ' US ' }, actor);
    expect(writeShellFile).toHaveBeenLastCalledWith(expect.objectContaining({ defaultCulture: 'us' }));

    await updatePlatformShell('private-vertical', { ...baseInput, defaultCulture: null }, actor);
    expect(writeShellFile).toHaveBeenLastCalledWith(expect.objectContaining({ defaultCulture: null }));
  });

  it('drops a default that the new allowed list locks', async () => {
    await updatePlatformShell('private-vertical', { ...baseInput, allowedCultures: ['us'] }, actor);
    expect(writeShellFile).toHaveBeenCalledWith(
      expect.objectContaining({ allowedCultures: ['us'], defaultCulture: null }),
    );
  });

  it('drops the default for redirect portals', async () => {
    await updatePlatformShell(
      'private-vertical',
      { ...baseInput, entryMode: 'redirect', redirectToSegment: 'studio', redirectToCulture: 'us' },
      actor,
    );
    expect(writeShellFile).toHaveBeenCalledWith(expect.objectContaining({ defaultCulture: null }));
  });
});
