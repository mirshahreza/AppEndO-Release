import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'worker_threads';
import { decodeIsolateValue, encodeIsolateValue } from './isolateCodec';
import { ISOLATE_WORKER_SOURCE } from './isolateWorkerSource';

/**
 * Reusable isolate engine: runs untrusted JavaScript inside QuickJS (WebAssembly) hosted by a pool
 * of `worker_threads`, so a busy run never blocks the main event loop. Code inside the isolate has
 * no `require`, file system, network or `process`; it reaches the host only through the surface
 * prelude's calls to the async host capabilities passed to `runInIsolate` (one message round trip
 * each, JSON in and out) and a few worker-local sync helpers (`regexMatch`, `validateSchema`,
 * `resolveModule`, see `isolateWorkerSource.ts`).
 *
 * Server Functions (`sandboxWorkerPool.ts`), workflow inline code, edge domain actions and the
 * package runtimes (API handlers, install hooks, workflow actions under
 * `src/server/services/package-runtime/` and `src/server/domain/workflow/actions/`) all use it.
 */

/** Async host capability, run on the main thread. Payload and result are JSON-safe values (Dates survive). */
export type IsolateHostCapability = (payload: unknown) => Promise<unknown>;

export type IsolateRunRequest = {
  /** Used in timeout messages, e.g. "Server function". */
  label: string;
  /** Surface prelude: plain JS run before `code`; it takes `globalThis.__isolate` and defines the globals user code sees. */
  prelude: string;
  /** Script evaluated after the prelude; its completion value may be a promise, which the run awaits. */
  code: string;
  filename: string;
  /** JSON-safe data the prelude reads as `__isolate.data`. */
  data: unknown;
  /** CPU budget: total time spent executing inside the isolate (waiting on host calls does not count; see `WALL_CLOCK_GRACE_MS` for that). */
  timeoutMs: number;
  memoryLimitMb: number;
  maxStackBytes?: number;
  /** Folder developer libraries are read from by `resolveModule`; no libraries when omitted. */
  libsRoot?: string;
  /**
   * Per-capability reply deadlines enforced in the worker (the call rejects with `message`). `totalMs` is
   * how much longer the whole run may take once it uses the capability (default: `ms`).
   */
  hostCallTimeouts?: Record<string, { ms: number; message: string; totalMs?: number }>;
};

export type IsolateRunResult =
  | {
    ok: true;
    /** Value the prelude's `__isolateOutput()` returned, decoded. */
    output: unknown;
    /** True when the code's promise never settled and nothing was left to wait for. */
    stalled: boolean;
  }
  | {
    ok: false;
    error: string;
    errorName: string;
    errorStackLine: string;
  };

type WorkerHostCallMessage = {
  type: 'hostCall';
  jobId: number;
  id: number;
  name: string;
  payload: string;
};

type WorkerDoneMessage = {
  type: 'done';
  jobId: number;
  ok: boolean;
  output?: string;
  stalled?: boolean;
  error?: string;
  errorName?: string;
  errorStackLine?: string;
  retire?: boolean;
};

type WorkerOutboundMessage = WorkerHostCallMessage | WorkerDoneMessage;

type PoolWorker = {
  worker: Worker;
  busy: boolean;
  retireAfterRun: boolean;
};

type PendingRun = {
  request: IsolateRunRequest;
  capabilities: Record<string, IsolateHostCapability>;
  resolve: (value: IsolateRunResult) => void;
  reject: (error: Error) => void;
};

const MAX_POOL_WORKERS = Math.max(2, Math.min(os.cpus().length, 8));
/** V8 heap of the host worker itself; isolate memory is the QuickJS runtime limit per run. */
const WORKER_HEAP_LIMIT_MB = 256;
export const DEFAULT_ISOLATE_MAX_STACK_BYTES = 1024 * 1024;
/** Workers resolve their own dependencies (QuickJS, RE2, Ajv) from this module's location, not the working directory. */
const WORKER_MODULE_BASE = fileURLToPath(import.meta.url);

/**
 * #327 R6 — `timeoutMs` counts only time inside the isolate, so a loop of short host calls would hold a
 * worker for ever. The run's real time ends at `timeoutMs`, plus a grace for the worker to answer by
 * itself, plus for each kind of host call it made what that kind may take in total. The allowance is
 * what lets a function wait for a slow workflow or HTTP service; the maximum holds whatever is declared.
 */
const WALL_CLOCK_GRACE_MS = 2_000;
const DEFAULT_HOST_CALL_ALLOWANCE_MS = 60_000;
const MAX_WALL_CLOCK_MS = 180_000;
/** Runs waiting for a worker; more are refused at once instead of piling up in memory. */
const MAX_QUEUED_RUNS = 200;
export const ISOLATE_BUSY_ERROR_NAME = 'IsolateBusyError';

let nextJobId = 1;
let poolWorkers: PoolWorker[] = [];
const runQueue: PendingRun[] = [];

const waitForWorkerReady = (worker: Worker): Promise<void> => new Promise((resolve, reject) => {
  const onMessage = (message: { type?: string; error?: string }) => {
    if (message?.type === 'ready') {
      cleanup();
      resolve();
    } else if (message?.type === 'failed') {
      cleanup();
      reject(new Error(message.error || 'Isolate worker failed to start.'));
    }
  };
  const onError = (error: Error) => {
    cleanup();
    reject(error);
  };
  const cleanup = () => {
    worker.off('message', onMessage);
    worker.off('error', onError);
  };
  worker.on('message', onMessage);
  worker.on('error', onError);
});

const createPoolWorker = async (): Promise<PoolWorker> => {
  const worker = new Worker(ISOLATE_WORKER_SOURCE, {
    eval: true,
    workerData: { moduleBase: WORKER_MODULE_BASE },
    resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_LIMIT_MB },
  });
  try {
    await waitForWorkerReady(worker);
  } catch (error) {
    await worker.terminate().catch(() => undefined);
    throw error;
  }
  return { worker, busy: false, retireAfterRun: false };
};

const removePoolWorker = (target: PoolWorker): void => {
  poolWorkers = poolWorkers.filter((entry) => entry !== target);
};

const toResult = (message: WorkerDoneMessage): IsolateRunResult => {
  if (!message.ok) {
    return {
      ok: false,
      error: message.error || 'Isolate run failed.',
      errorName: message.errorName || 'Error',
      errorStackLine: message.errorStackLine || '',
    };
  }
  try {
    return {
      ok: true,
      output: decodeIsolateValue(message.output ?? encodeIsolateValue(undefined)),
      stalled: Boolean(message.stalled),
    };
  } catch {
    return { ok: false, error: 'Isolate output could not be read.', errorName: 'Error', errorStackLine: '' };
  }
};

const dispatchRun = (pooledWorker: PoolWorker, pending: PendingRun): void => {
  const jobId = nextJobId++;
  pooledWorker.busy = true;
  let settled = false;

  const startedAt = Date.now();
  let allowedMs = pending.request.timeoutMs + WALL_CLOCK_GRACE_MS;
  const usedCapabilities = new Set<string>();
  let deadlineTimer: NodeJS.Timeout | undefined;
  const armDeadline = (): void => {
    clearTimeout(deadlineTimer);
    const limitMs = Math.min(allowedMs, MAX_WALL_CLOCK_MS);
    deadlineTimer = setTimeout(() => {
      // One more turn: if this thread was the busy one, the worker's answer may be waiting already.
      deadlineTimer = setTimeout(() => {
        void release(() => pending.resolve({
          ok: false,
          error: `${pending.request.label} was stopped: it took longer than ${Math.round(limitMs / 1000)} seconds, waiting included.`,
          errorName: 'TimeoutError',
          errorStackLine: '',
        }), true);
      }, 100);
    }, Math.max(0, startedAt + limitMs - Date.now()));
  };

  const release = async (finish: () => void, retireWorker: boolean) => {
    if (settled) return;
    settled = true;
    clearTimeout(deadlineTimer);
    pooledWorker.worker.removeAllListeners('message');
    pooledWorker.worker.removeAllListeners('error');
    pooledWorker.worker.removeAllListeners('exit');
    if (retireWorker || pooledWorker.retireAfterRun) {
      removePoolWorker(pooledWorker);
      await pooledWorker.worker.terminate().catch(() => undefined);
    } else {
      pooledWorker.busy = false;
    }
    finish();
    void drainRunQueue();
  };

  const answerHostCall = async (message: WorkerHostCallMessage) => {
    const capability = Object.prototype.hasOwnProperty.call(pending.capabilities, message.name)
      ? pending.capabilities[message.name]
      : undefined;
    let reply: { payload?: string; error?: string };
    if (!capability) {
      reply = { error: `Host capability "${message.name}" is not available in this run.` };
    } else {
      try {
        const result = await capability(decodeIsolateValue(message.payload));
        reply = { payload: encodeIsolateValue(result) };
      } catch (error: unknown) {
        reply = { error: error instanceof Error ? error.message : String(error || 'Host call failed.') };
      }
    }
    if (settled) return;
    pooledWorker.worker.postMessage({ type: 'hostCallResult', jobId, id: message.id, ...reply });
  };

  pooledWorker.worker.on('message', (message: WorkerOutboundMessage) => {
    if (!message || message.jobId !== jobId) return;
    if (message.type === 'hostCall') {
      if (Object.prototype.hasOwnProperty.call(pending.capabilities, message.name) && !usedCapabilities.has(message.name)) {
        usedCapabilities.add(message.name);
        const declared = pending.request.hostCallTimeouts?.[message.name];
        allowedMs += declared ? declared.totalMs ?? declared.ms : DEFAULT_HOST_CALL_ALLOWANCE_MS;
        armDeadline();
      }
      void answerHostCall(message);
      return;
    }
    if (message.type === 'done') {
      void release(() => pending.resolve(toResult(message)), Boolean(message.retire));
    }
  });
  pooledWorker.worker.on('error', (error: Error) => {
    void release(() => pending.reject(error), true);
  });
  pooledWorker.worker.on('exit', (code) => {
    void release(() => pending.reject(new Error(`Isolate worker exited with code ${code}`)), true);
  });

  pooledWorker.worker.postMessage({
    type: 'run',
    jobId,
    label: pending.request.label,
    prelude: pending.request.prelude,
    code: pending.request.code,
    filename: pending.request.filename,
    data: encodeIsolateValue(pending.request.data),
    timeoutMs: pending.request.timeoutMs,
    memoryLimitMb: pending.request.memoryLimitMb,
    maxStackBytes: pending.request.maxStackBytes ?? DEFAULT_ISOLATE_MAX_STACK_BYTES,
    libsRoot: pending.request.libsRoot,
    hostCallTimeouts: pending.request.hostCallTimeouts,
  });
  armDeadline();
};

let creatingWorkers = 0;

const drainRunQueue = async (): Promise<void> => {
  while (runQueue.length > 0) {
    const idleWorker = poolWorkers.find((entry) => !entry.busy);
    if (idleWorker) {
      const pending = runQueue.shift();
      if (pending) dispatchRun(idleWorker, pending);
      continue;
    }
    if (poolWorkers.length + creatingWorkers >= MAX_POOL_WORKERS) {
      return;
    }
    creatingWorkers += 1;
    let created: PoolWorker | null = null;
    try {
      created = await createPoolWorker();
    } catch (error: unknown) {
      const pending = runQueue.shift();
      pending?.reject(new Error(`Failed to create isolate worker: ${error instanceof Error ? error.message : String(error)}`));
    } finally {
      creatingWorkers -= 1;
    }
    if (created) {
      poolWorkers.push(created);
    }
  }
};

export const runInIsolate = (
  request: IsolateRunRequest,
  capabilities: Record<string, IsolateHostCapability> = {},
): Promise<IsolateRunResult> => new Promise((resolve, reject) => {
  if (runQueue.length >= MAX_QUEUED_RUNS) {
    resolve({
      ok: false,
      error: 'The server is busy running other functions. Try again in a moment.',
      errorName: ISOLATE_BUSY_ERROR_NAME,
      errorStackLine: '',
    });
    return;
  }
  runQueue.push({ request, capabilities, resolve, reject });
  void drainRunQueue();
});

export const shutdownIsolatePool = async (): Promise<void> => {
  const workers = poolWorkers;
  poolWorkers = [];
  const queued = runQueue.splice(0, runQueue.length);
  for (const pending of queued) {
    pending.reject(new Error('Isolate pool shut down.'));
  }
  await Promise.all(workers.map((entry) => entry.worker.terminate().catch(() => undefined)));
};

/** Drops every worker (e.g. after developer libraries change, so cached library source is re-read). Busy workers finish their run first. */
export const retireIsolateWorkers = (): void => {
  for (const entry of poolWorkers) {
    entry.retireAfterRun = true;
  }
  const idle = poolWorkers.filter((entry) => !entry.busy);
  poolWorkers = poolWorkers.filter((entry) => entry.busy);
  for (const entry of idle) {
    void entry.worker.terminate().catch(() => undefined);
  }
};

export const resetIsolatePoolForTests = async (): Promise<void> => {
  await shutdownIsolatePool();
};
