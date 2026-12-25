/**
 * Requests the built page starts from its <head>, while the browser still downloads the app code
 * (`scripts/vite/firstRequestsScript.ts`). Each answer is used once; later calls go to the network.
 */
declare global {
  interface Window {
    __appendoFirstRequests?: Record<string, Promise<Response>>;
  }
}

/** The started request for `path`, or null when there is none or it was already used. */
export function takeFirstRequest(path: string): Promise<Response> | null {
  const started = typeof window === 'undefined' ? undefined : window.__appendoFirstRequests;
  const request = started?.[path];
  if (!started || !request) return null;
  delete started[path];
  return request;
}

const orAbort = <T>(promise: Promise<T>, signal: AbortSignal | null | undefined): Promise<T> => {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
};

/** `fetch` that uses the request started in the page's head. A failed or 5xx one is sent again. */
export async function fetchFirst(path: string, init: RequestInit = {}): Promise<Response> {
  const started = takeFirstRequest(path);
  if (started) {
    const response = await orAbort(started, init.signal).catch((error: unknown) => {
      if (init.signal?.aborted) throw error;
      return null;
    });
    if (response && response.status < 500) return response;
  }
  return globalThis.fetch(path, init);
}
