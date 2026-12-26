import { expect, it } from 'vitest';
import { readClientDiagnostics, recordPageSpeed } from '../clientDiagnosticsStore';

it('groups visits by route without ids, and ignores what is not a measurement', () => {
  recordPageSpeed([
    { route: '/studio/users/12', lcpMs: 1000, inpMs: 40, cls: 0.1 },
    { route: '/studio/users/13', inpMs: 80 },
    { route: '/studio/users/14', inpMs: 200, cls: -1 },
    { route: '/studio/users/15', inpMs: 60, lcpMs: '5' },
    { route: '/studio/users/16' },
    { route: 'https://example.com', inpMs: 1 },
    null,
  ]);
  for (const other of [undefined, 'x', { route: '/a' }]) recordPageSpeed(other);
  expect(readClientDiagnostics().pageSpeed).toEqual([
    { route: '/studio/users/:id', visits: 4, lcpMs: 1000, inpMs: 80, cls: 0.1, at: expect.any(String) },
  ]);

  for (let index = 0; index < 300; index += 1) recordPageSpeed([{ route: `/p${index}`, inpMs: 1 }]);
  expect(readClientDiagnostics().pageSpeed).toHaveLength(200);
});
