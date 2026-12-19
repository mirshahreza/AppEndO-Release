import { describe, expect, it } from 'vitest';
import { installedServerVerticals } from '../installedServerVerticals';

describe('installedServerVerticals (platform repo)', () => {
  it('ships no private vertical server modules', () => {
    expect(installedServerVerticals).toEqual([]);
  });
});