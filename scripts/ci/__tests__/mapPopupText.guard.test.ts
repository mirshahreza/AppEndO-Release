// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMapPopupText } from '../../../src/shared/ui/UiMap';

const listSources = (directory: string): string[] => (
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : listSources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  })
);

describe('map popups (#327 X4)', () => {
  it('writes a label from a data row as text', () => {
    const node = createMapPopupText('<img src=x onerror=alert(1)>');
    expect(node.children).toHaveLength(0);
    expect(node.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('never gives Leaflet a string, which it reads as HTML', () => {
    const offenders = listSources(path.resolve('src'))
      .filter((file) => /\.(?:bindPopup|bindTooltip|setPopupContent|setTooltipContent)\((?!\s*createMapPopupText\()/.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(process.cwd(), file));
    expect(offenders).toEqual([]);
  });
});
