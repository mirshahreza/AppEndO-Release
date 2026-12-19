import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiPost } from '../client';
import {
  flushComponentUsageHitsForTests,
  postComponentUsageHit,
  resetComponentUsageHitQueueForTests,
} from '../componentUsageHit';

vi.mock('../client', () => ({
  apiPost: vi.fn(async () => ({ data: {}, response: { ok: true } })),
}));

describe('component usage hit batching', () => {
  afterEach(() => {
    resetComponentUsageHitQueueForTests();
    vi.mocked(apiPost).mockClear();
  });

  it('sends several hits as one request', () => {
    postComponentUsageHit({ name: 'Shell', kind: 'shell' });
    postComponentUsageHit({ name: 'Members', kind: 'package' });
    postComponentUsageHit({ name: 'Dossier', kind: 'designer' });
    expect(apiPost).not.toHaveBeenCalled();

    flushComponentUsageHitsForTests();

    expect(apiPost).toHaveBeenCalledTimes(1);
    expect(apiPost).toHaveBeenCalledWith('/api/component-usage/hit', {
      hits: [
        { name: 'Shell', kind: 'shell' },
        { name: 'Members', kind: 'package' },
        { name: 'Dossier', kind: 'designer' },
      ],
    });
  });
});
