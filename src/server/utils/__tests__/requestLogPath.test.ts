import { describe, expect, it } from 'vitest';
import { requestLogPath } from '../requestLogPath';

describe('requestLogPath (#327 L10)', () => {
  it('drops the query string and masks secrets in the path', () => {
    expect(requestLogPath('/api/users/12?code=secret')).toBe('/api/users/12');
    expect(requestLogPath('/api/workflow-hooks/abc')).toBe('/api/workflow-hooks/[REDACTED]');
    expect(requestLogPath('/api/component-designer/preview/staging/abc')).toBe('/api/component-designer/preview/staging/[REDACTED]');
    expect(requestLogPath('/api/packages/demo/hook/Zk3v9QmX2LpT8sRwYb71NcDe/events')).toBe('/api/packages/demo/hook/[REDACTED]/events');
    expect(requestLogPath(`/api/x/${'a1'.repeat(16)}`)).toBe('/api/x/[REDACTED]');
  });

  it('keeps ids and names that help to read the log', () => {
    for (const path of [
      '/api/workflows/0b0e7c0a-3a56-4d7f-9a52-3f0d6b1a2c3d',
      '/api/component-designer/drafts/user-notification-dispatches-list-2',
      '/',
    ]) expect(requestLogPath(path)).toBe(path);
  });
});
