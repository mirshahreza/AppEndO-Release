import { describe, expect, it } from 'vitest';
import { jobWorkerBackoffMs } from '../jobWorker.service';

describe('job worker poll backoff', () => {
  it('starts idle polls at 5s and doubles until 60s', () => {
    expect(jobWorkerBackoffMs(5000, 1)).toBe(5000);
    expect(jobWorkerBackoffMs(5000, 2)).toBe(10000);
    expect(jobWorkerBackoffMs(5000, 4)).toBe(40000);
    expect(jobWorkerBackoffMs(5000, 8)).toBe(60000);
  });
});
