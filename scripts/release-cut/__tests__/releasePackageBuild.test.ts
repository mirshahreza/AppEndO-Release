import { describe, expect, it } from 'vitest';
import {
  missingPackageArtifactMessage,
  parseBuildPackagesFlag,
  requiredReleasePackageIds,
  resolveBuildPackageIds,
} from '../releasePackageBuild';

const known = ['private-vertical', 'pack-a', 'pack-b'];

describe('parseBuildPackagesFlag', () => {
  it('reuses every package when the flag is absent', () => {
    expect(parseBuildPackagesFlag(['--push'], known)).toEqual({ enabled: false, ids: [] });
  });

  it('rebuilds the required set when the flag has no list', () => {
    expect(parseBuildPackagesFlag(['--build-packages'], known)).toEqual({ enabled: true, ids: null });
    expect(parseBuildPackagesFlag(['--build-packages='], known).ids).toBeNull();
  });

  it('accepts a scoped list and rejects unknown ids', () => {
    expect(parseBuildPackagesFlag(['--build-packages=private-vertical,pack-a'], known).ids).toEqual(['private-vertical', 'pack-a']);
    expect(parseBuildPackagesFlag(['--build-packages', 'pack-b'], known).ids).toEqual(['pack-b']);
    expect(() => parseBuildPackagesFlag(['--build-packages=nope'], known)).toThrow(/Unknown --build-packages/);
  });
});

describe('required package ids', () => {
  const input = {
    publishPackageIds: ['private-vertical'],
    publicOssPackageIds: ['pack-a'],
    skipOss: false,
  };

  it('adds public release packages unless oss is skipped', () => {
    expect(requiredReleasePackageIds(input)).toEqual(['private-vertical', 'pack-a']);
    expect(requiredReleasePackageIds({ ...input, skipOss: true })).toEqual(['private-vertical']);
  });

  it('resolves opt-in builds against the required set', () => {
    const required = requiredReleasePackageIds(input);
    expect(resolveBuildPackageIds({ enabled: false, ids: [] }, required)).toEqual([]);
    expect(resolveBuildPackageIds({ enabled: true, ids: null }, required)).toEqual(required);
    expect(resolveBuildPackageIds({ enabled: true, ids: ['private-vertical'] }, required)).toEqual(['private-vertical']);
  });

  it('names the opt-in flag when a zip is missing', () => {
    expect(missingPackageArtifactMessage('private-vertical', ['runtime/package-artifacts/private-vertical/private-vertical-*.zip']))
      .toContain('--build-packages=private-vertical');
  });
});
