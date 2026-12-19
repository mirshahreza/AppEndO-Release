import type { ChangelogSection } from '../../api/contracts/releaseInfo/types';

const SECTION_HEADING = /^## \[([^\]]+)\]\s*-\s*(\d{4}-\d{2}-\d{2})\s*$/;

/**
 * Parse Keep a Changelog sections (newest first in file; returned in file order).
 */
export function parseChangelogMarkdown(markdown: string): ChangelogSection[] {
  const lines = markdown.split(/\r?\n/);
  const sections: ChangelogSection[] = [];
  let current: ChangelogSection | null = null;
  const bodyLines: string[] = [];

  const flush = (): void => {
    if (!current) return;
    sections.push({
      ...current,
      bodyMarkdown: bodyLines.join('\n').trim(),
    });
    bodyLines.length = 0;
    current = null;
  };

  for (const line of lines) {
    const match = SECTION_HEADING.exec(line.trim());
    if (match) {
      flush();
      current = { version: match[1], date: match[2], bodyMarkdown: '' };
      continue;
    }
    if (current) {
      bodyLines.push(line);
    }
  }
  flush();
  return sections;
}