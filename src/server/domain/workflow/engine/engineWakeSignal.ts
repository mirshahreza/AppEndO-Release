import type { Tx } from './txTypes';

/**
 * Tells the engine worker of this process that a node can be dispatched now, so it does not sleep
 * out its idle backoff (issue #326). Every write that makes a node READY calls `signalEngineWork`.
 * No-op where no worker runs; such a process is covered by the worker's own idle probe.
 *
 * This module imports nothing of the engine: the write paths can use it without an import cycle.
 */
let wakeListener: (() => void) | null = null;

export const setEngineWakeListener = (listener: (() => void) | null): void => {
  wakeListener = listener;
};

/** Pass the open transaction: the worker must not look before the READY row is committed. */
export const signalEngineWork = (tx?: Tx): void => {
  if (tx) {
    tx.afterCommit(() => { wakeListener?.(); });
    return;
  }
  wakeListener?.();
};
