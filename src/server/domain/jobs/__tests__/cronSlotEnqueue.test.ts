import { describe, expect, it } from 'vitest';
import { resolveCronSlotEnqueueRace } from '../cronSlotEnqueue';

describe('resolveCronSlotEnqueueRace', () => {
  it('keeps our job when it is the only row', () => {
    expect(resolveCronSlotEnqueueRace(10, [{ id: 10, status: 'pending' }])).toEqual({
      keepId: 10,
      created: true,
      cancelIds: [],
    });
  });

  it('keeps the lowest id and cancels pending duplicates when two processes inserted', () => {
    expect(
      resolveCronSlotEnqueueRace(12, [
        { id: 11, status: 'pending' },
        { id: 12, status: 'pending' },
      ]),
    ).toEqual({
      keepId: 11,
      created: false,
      cancelIds: [12],
    });
  });

  it('cancels our pending insert when a lower id already exists in any status', () => {
    expect(
      resolveCronSlotEnqueueRace(20, [
        { id: 7, status: 'completed' },
        { id: 20, status: 'pending' },
      ]),
    ).toEqual({
      keepId: 7,
      created: false,
      cancelIds: [20],
    });
  });

  it('does not cancel a running duplicate — only pending extras', () => {
    expect(
      resolveCronSlotEnqueueRace(3, [
        { id: 3, status: 'pending' },
        { id: 9, status: 'running' },
      ]),
    ).toEqual({
      keepId: 3,
      created: true,
      cancelIds: [],
    });
  });
});
