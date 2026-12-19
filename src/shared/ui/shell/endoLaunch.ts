import { useSyncExternalStore } from 'react';
import {
  normalizeAiChatLaunchDescriptor,
  type AiChatLaunchDescriptor,
} from '../../api/contracts/ai/chatContextEntity';
import { toAiChatContextEntityRef } from '../../api/contracts/ai/chatContextEntity';
import { buildHrefWithEndoLaunch } from '../../routing/endoLaunchDeepLink';
import { openPersistedEndo } from './usePersistedEndoOpen';

/**
 * The one global way to open the AppEndO panel about a record (CACL-0-1). A surface calls
 * `launchEndoWithEntity(descriptor)`; the panel picks up the pending launch, starts a new
 * session for it, and clears it with `consumeEndoLaunch`.
 */
export type PendingEndoLaunch = AiChatLaunchDescriptor & {
  /** Increases on every launch, so launching the same record twice still starts over. */
  nonce: number;
};

type Listener = () => void;

let pending: PendingEndoLaunch | null = null;
let nextNonce = 1;
const listeners = new Set<Listener>();

const notify = (): void => {
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = (): PendingEndoLaunch | null => pending;

export type LaunchEndoWithEntityOptions = {
  /** When true (default), sync `?appendo=v1.{type}.{id}` into the address bar for bookmark/share (CACL-Q8). */
  syncDeepLink?: boolean;
};

/** Open the panel with a record attached. Returns false (and opens nothing) for a bad descriptor. */
export const launchEndoWithEntity = (
  descriptor: AiChatLaunchDescriptor,
  options?: LaunchEndoWithEntityOptions,
): boolean => {
  const normalized = normalizeAiChatLaunchDescriptor(descriptor);
  if (!normalized) return false;
  pending = { ...normalized, nonce: nextNonce++ };
  notify();
  openPersistedEndo();
  const syncDeepLink = options?.syncDeepLink !== false;
  if (syncDeepLink && typeof window !== 'undefined') {
    const ref = toAiChatContextEntityRef(normalized);
    const nextHref = buildHrefWithEndoLaunch(
      `${window.location.pathname}${window.location.search}${window.location.hash}`,
      ref,
    );
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref !== currentHref) {
      window.history.replaceState(window.history.state, '', nextHref);
    }
  }
  return true;
};

/** The panel calls this once it has applied the launch with this nonce. */
export const consumeEndoLaunch = (nonce: number): void => {
  if (!pending || pending.nonce !== nonce) return;
  pending = null;
  notify();
};

export const usePendingEndoLaunch = (): PendingEndoLaunch | null => (
  useSyncExternalStore(subscribe, getSnapshot, () => null)
);

/** Test-only. */
export const resetEndoLaunchForTests = (): void => {
  pending = null;
  notify();
};
