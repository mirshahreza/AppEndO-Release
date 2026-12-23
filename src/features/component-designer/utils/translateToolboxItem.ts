import type { DesignerPaletteItem } from '../../../domain/component-designer/types';

export type TranslatedToolboxItem = DesignerPaletteItem & { englishLabel: string };

/** Toolbox name in the active culture; items without a key (package or custom ones) keep their own label. */
export const translateToolboxItem = (
  item: DesignerPaletteItem,
  t: (key: string) => string,
): TranslatedToolboxItem => {
  const key = `designer.toolbox.item.${item.id}`;
  const translated = t(key);
  return {
    ...item,
    label: translated && translated !== key ? translated : item.label,
    englishLabel: item.label,
  };
};
