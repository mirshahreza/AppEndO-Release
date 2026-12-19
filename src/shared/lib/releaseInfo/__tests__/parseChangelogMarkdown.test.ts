import { describe, expect, it } from 'vitest';
import { parseChangelogMarkdown } from '../parseChangelogMarkdown';

describe('parseChangelogMarkdown', () => {
  it('parses Keep a Changelog version sections', () => {
    const md = `# Changelog

## [0.0.2] - 2026-01-02

### Added

- Widget

## [0.0.1] - 2026-01-01

### Fixed

- Bug
`;
    const sections = parseChangelogMarkdown(md);
    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatchObject({ version: '0.0.2', date: '2026-01-02' });
    expect(sections[0].bodyMarkdown).toContain('Widget');
    expect(sections[1].version).toBe('0.0.1');
  });
});