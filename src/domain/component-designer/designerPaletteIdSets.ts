import type { DesignerNode } from './types';

/** Form input palette items that expose validation inspector fields. */
export const DESIGNER_FORM_INPUT_PALETTE_ITEM_IDS = [
  'heroui.input-text',
  'heroui.textarea',
  'heroui.number-input',
  'heroui.select',
  'heroui.autocomplete',
  'heroui.entity-picker',
  'heroui.date-picker',
  'form.date-range',
  'form.code-editor',
  'form.html-editor',
  'form.markdown-editor',
  'form.mask-input',
  'form.calculator',
  'form.relation-tags-list',
  'form.base-info-record',
  'heroui.color-control',
  'heroui.tags-input',
] as const;

export type DesignerFormInputPaletteItemId = typeof DESIGNER_FORM_INPUT_PALETTE_ITEM_IDS[number];

export const DESIGNER_FORM_INPUT_PALETTE_ITEM_ID_SET = new Set<string>(DESIGNER_FORM_INPUT_PALETTE_ITEM_IDS);

/** Palette items that support hover (mouse enter) event bindings. */
export const DESIGNER_HOVER_EVENT_PALETTE_ITEM_IDS = [
  ...DESIGNER_FORM_INPUT_PALETTE_ITEM_IDS,
  'heroui.button-solid',
  'heroui.button-outline',
  'heroui.link',
  'heroui.chip',
  'heroui.avatar',
  'heroui.tooltip-trigger',
] as const;

export const DESIGNER_HOVER_EVENT_PALETTE_ITEM_ID_SET = new Set<string>(DESIGNER_HOVER_EVENT_PALETTE_ITEM_IDS);

const RAW_CONTAINER_TYPES = new Set(['root', 'container', 'list', 'system-slot', 'platform-nav', 'reusable-slot']);

export function readDesignerPaletteItemId(node: DesignerNode): string {
  const stored = node.props._designerPaletteItemId;
  return typeof stored === 'string' ? stored.trim() : '';
}

/** Container check for published runtime. Does not load the designer palette catalog. */
export function isRuntimeContainerNode(node: DesignerNode): boolean {
  if (RAW_CONTAINER_TYPES.has(node.type)) {
    return true;
  }
  const paletteId = readDesignerPaletteItemId(node);
  if (!paletteId) {
    return false;
  }
  return paletteId.startsWith('layout.')
    || paletteId === 'html.form'
    || paletteId === 'heroui.card'
    || paletteId === 'heroui.tabs'
    || paletteId === 'heroui.accordion-item'
    || paletteId === 'heroui.modal'
    || paletteId === 'heroui.alert-dialog'
    || paletteId === 'heroui.drawer'
    || paletteId === 'heroui.table'
    || paletteId === 'heroui.data-grid'
    || paletteId === 'heroui.app-table-grid'
    || paletteId === 'heroui.crud-set'
    || paletteId === 'heroui.record-form'
    || paletteId === 'heroui.field-container'
    || paletteId === 'heroui.toolbar'
    || paletteId === 'heroui.wizard'
    || paletteId === 'heroui.floating-panel'
    || paletteId === 'heroui.sidebar-menu';
}
