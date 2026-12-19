import { describe, expect, it } from 'vitest';
import { MAINTENANCE_CULTURES, maintenanceTexts, renderMaintenancePage } from '../src/maintenancePage';

describe('maintenance page (issue #312)', () => {
  it('reads the maintenance texts of every culture from the culture packs', () => {
    const texts = maintenanceTexts();
    expect(Object.keys(texts)).toEqual([...MAINTENANCE_CULTURES]);
    expect(texts.us.title).not.toMatch(/[؀-ۿ]/);
    expect(texts.iq.title).not.toMatch(/[پچژگیک]/);
    expect(texts.ir.title).not.toMatch(/[يكة]/);
  });

  it('renders a page with no hardcoded visible text and no leftover placeholder', () => {
    const html = renderMaintenancePage();
    expect(html).not.toContain('__APPENDO_MAINTENANCE_TEXTS__');
    const markup = html.replace(/<script>[\s\S]*<\/script>/, '').replace(/<style>[\s\S]*<\/style>/, '');
    expect(markup.replace(/<[^>]+>/g, '').trim()).toBe('');
    for (const text of Object.values(maintenanceTexts())) expect(html).toContain(JSON.stringify(text.title).slice(1, -1));
  });
});
