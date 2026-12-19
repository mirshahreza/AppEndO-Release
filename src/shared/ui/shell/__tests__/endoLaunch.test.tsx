// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiChatLaunchDescriptor } from '../../../api/contracts/ai/chatContextEntity';
import {
  consumeEndoLaunch,
  launchEndoWithEntity,
  resetEndoLaunchForTests,
  usePendingEndoLaunch,
} from '../endoLaunch';
import { resetPersistedEndoOpenForTests, usePersistedEndoOpen } from '../usePersistedEndoOpen';

const descriptor: AiChatLaunchDescriptor = {
  source: 'feedback-inbox',
  entityType: 'feedback',
  entityId: 31,
  title: 'Ticket #31',
  suggestedPrompt: 'Summarize this ticket and suggest the next step.',
};

describe('launchEndoWithEntity (CACL-0-1)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetPersistedEndoOpenForTests();
    resetEndoLaunchForTests();
  });

  it('opens the app-wide panel and leaves one pending launch for it', () => {
    const open = renderHook(() => usePersistedEndoOpen());
    const pending = renderHook(() => usePendingEndoLaunch());
    expect(open.result.current[0]).toBe(false);

    act(() => {
      expect(launchEndoWithEntity(descriptor, { syncDeepLink: false })).toBe(true);
    });

    expect(open.result.current[0]).toBe(true);
    expect(pending.result.current).toMatchObject(descriptor);
  });

  it('gives every launch a new nonce and clears only the consumed one', () => {
    const pending = renderHook(() => usePendingEndoLaunch());
    act(() => {
      launchEndoWithEntity(descriptor, { syncDeepLink: false });
    });
    const first = pending.result.current!.nonce;
    act(() => {
      launchEndoWithEntity(descriptor, { syncDeepLink: false });
    });
    const second = pending.result.current!.nonce;
    expect(second).toBeGreaterThan(first);

    act(() => {
      consumeEndoLaunch(first);
    });
    expect(pending.result.current?.nonce).toBe(second);

    act(() => {
      consumeEndoLaunch(second);
    });
    expect(pending.result.current).toBeNull();
  });

  it('refuses a bad descriptor and does not open the panel', () => {
    const open = renderHook(() => usePersistedEndoOpen());
    act(() => {
      expect(launchEndoWithEntity({ ...descriptor, entityId: 0 })).toBe(false);
    });
    expect(open.result.current[0]).toBe(false);
  });
});
