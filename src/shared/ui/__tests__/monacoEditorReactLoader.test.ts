import { describe, expect, it } from 'vitest';
import { isTransientMonacoEditorLoadError } from '../monacoEditorReactLoader';

describe('isTransientMonacoEditorLoadError', () => {
  it('flags Vite dev and Monaco hook races as retryable', () => {
    expect(isTransientMonacoEditorLoadError(new Error("Cannot read properties of null (reading 'useState')"))).toBe(true);
    expect(isTransientMonacoEditorLoadError(new Error('Failed to fetch dynamically imported module'))).toBe(true);
    expect(isTransientMonacoEditorLoadError(new Error('504 Outdated Optimize Dep'))).toBe(true);
  });
});