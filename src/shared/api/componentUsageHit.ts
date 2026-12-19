import type { ComponentUsageHitBody } from './contracts/component-usage/hit';
import { apiPost } from './client';

const FLUSH_MS = 4_000;

type UsageHitPayload = {
  hits: ComponentUsageHitBody[];
};

let queue: ComponentUsageHitBody[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let unloadHooked = false;

function flushComponentUsageHits(useBeacon: boolean): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (queue.length === 0) {
    return;
  }
  const hits = queue;
  queue = [];
  const payload: UsageHitPayload = { hits };
  if (
    useBeacon
    && typeof navigator !== 'undefined'
    && typeof navigator.sendBeacon === 'function'
  ) {
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    if (navigator.sendBeacon('/api/component-usage/hit', blob)) {
      return;
    }
  }
  void apiPost('/api/component-usage/hit', payload).catch(() => undefined);
}

function scheduleComponentUsageFlush(): void {
  if (flushTimer !== null) {
    return;
  }
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushComponentUsageHits(false);
  }, FLUSH_MS);
}

function hookComponentUsageUnload(): void {
  if (unloadHooked || typeof window === 'undefined') {
    return;
  }
  unloadHooked = true;
  window.addEventListener('pagehide', () => {
    flushComponentUsageHits(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushComponentUsageHits(true);
    }
  });
}

/** Queue a runtime hit and send the session's hits as one periodic batch. */
export function postComponentUsageHit(body: ComponentUsageHitBody): void {
  queue.push(body);
  hookComponentUsageUnload();
  scheduleComponentUsageFlush();
}

export function resetComponentUsageHitQueueForTests(): void {
  queue = [];
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export function flushComponentUsageHitsForTests(): void {
  flushComponentUsageHits(false);
}
