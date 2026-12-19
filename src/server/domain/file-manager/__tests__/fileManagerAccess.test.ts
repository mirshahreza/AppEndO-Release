import { describe, expect, it } from 'vitest';
import { assertFileManagerMutationScope } from '../fileManagerAccess';

describe('assertFileManagerMutationScope', () => {
  it('allows workspace mutations for non-admin users', () => {
    expect(assertFileManagerMutationScope('workspace', false)).toBeNull();
  });

  it('blocks project scope mutations for non-admin users', () => {
    expect(assertFileManagerMutationScope('project', false)).toBeTruthy();
  });

  it('allows project scope mutations for admins', () => {
    expect(assertFileManagerMutationScope('project', true)).toBeNull();
  });
});