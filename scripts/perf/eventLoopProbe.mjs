// Loaded into the measured server with `node --import`. Once a second it appends the longest event-loop delay of that
// second, in milliseconds, to EVENT_LOOP_PROBE_FILE.
import fs from 'node:fs';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { isMainThread } from 'node:worker_threads';

const file = process.env.EVENT_LOOP_PROBE_FILE;
if (file && isMainThread) {
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  setInterval(() => {
    fs.appendFile(file, `${JSON.stringify({ at: Date.now(), maxMs: Math.round(delay.max / 1e6) })}\n`, () => undefined);
    delay.reset();
  }, 1_000).unref();
}
