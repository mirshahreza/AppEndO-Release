let pending = 0;

/** Counts `read` as running until its promise settles. */
export function trackPendingRead<T>(read: Promise<T>): Promise<T> {
  pending += 1;
  const done = () => { pending -= 1; };
  read.then(done, done);
  return read;
}

/** True while the app waits for an answer that may still add something to the page. */
export const hasPendingReads = (): boolean => pending > 0;
