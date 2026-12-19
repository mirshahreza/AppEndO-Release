import { describe, expect, it } from 'vitest';
import { jobWorkerBackoffMs } from '../jobWorker.service';

describe('job worker poll backoff', () => {
  it('claims again quickly while jobs are waiting', () => {
    expect(jobWorkerBackoffMs(5000, true, 3)).toBe(250);
  });

  it('starts idle polls at 5s and doubles until 60s', () => {
    expect(jobWorkerBackoffMs(5000, false, 1)).toBe(5000);
    expect(jobWorkerBackoffMs(5000, false, 2)).toBe(10000);
    expect(jobWorkerBackoffMs(5000, false, 4)).toBe(40000);
    expect(jobWorkerBackoffMs(5000, false, 8)).toBe(60000);
  });
});
