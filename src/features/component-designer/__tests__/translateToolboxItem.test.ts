import { describe, expect, it } from 'vitest';
import { getDesignerPaletteCatalog } from '../../../domain/component-designer/catalog';
import { buildPublicToolboxFromCatalog } from '../../../domain/component-designer/toolboxFromCatalog';
import fa from '../../../core/system-extensions/culture-packs/ir/bundle';
import { filterAndRankToolboxPalette } from '../utils/designerToolboxSearch';
import { translateToolboxItem } from '../utils/translateToolboxItem';

const tFa = (key: string) => (fa as Record<string, string>)[key] ?? key;

describe('translateToolboxItem', () => {
  const items = buildPublicToolboxFromCatalog(getDesignerPaletteCatalog());

  it('has a translated name for every built-in toolbox item', () => {
    const missing = items.filter((item) => tFa(`designer.toolbox.item.${item.id}`) === `designer.toolbox.item.${item.id}`);
    expect(missing.map((item) => item.id)).toEqual([]);
  });

  it('keeps the own label of an item without a key', () => {
    const item = { ...items[0], id: 'custom.x', label: 'My widget' };
    expect(translateToolboxItem(item, tFa).label).toBe('My widget');
  });

  it('finds an item by its translated and its English name', () => {
    const translated = items.map((item) => translateToolboxItem(item, tFa));
    const kanban = translated.find((item) => item.id === 'viz.kanban')!;
    for (const query of [kanban.label, 'Kanban']) {
      expect(filterAndRankToolboxPalette(translated, query).map((item) => item.id)).toContain('viz.kanban');
    }
  });
});
