import { MODELER_INSPECTOR_LIST_PREVIEW_COUNT } from '../../../shared/data-studio/modelerChipStyles';

export { MODELER_INSPECTOR_LIST_PREVIEW_COUNT };

export function sliceModelerInspectorList<T>(
  items: readonly T[],
  expanded: boolean,
  previewCount: number = MODELER_INSPECTOR_LIST_PREVIEW_COUNT,
): { visible: readonly T[]; hiddenCount: number } {
  const hiddenCount = Math.max(0, items.length - previewCount);
  if (expanded || hiddenCount === 0) {
    return { visible: items, hiddenCount };
  }
  return { visible: items.slice(0, previewCount), hiddenCount };
}

type TranslateFn = (key: string) => string;

export function modelerInspectorMoreLinkLabel(
  hiddenCount: number,
  expanded: boolean,
  t: TranslateFn,
): string {
  return expanded
    ? t('dataStudio.modeler.listPreview.showLess')
    : t('dataStudio.modeler.listPreview.more').replace('{count}', String(hiddenCount));
}

export function modelerInspectorMoreLinkAriaLabel(
  hiddenCount: number,
  expanded: boolean,
  t: TranslateFn,
): string {
  return expanded
    ? t('dataStudio.modeler.listPreview.showLess')
    : t('dataStudio.modeler.listPreview.showMore').replace('{count}', String(hiddenCount));
}
