export {
  DEFAULT_GRID_PAGE_SIZE as DEFAULT_PAGE_SIZE,
  GRID_PAGE_SIZES as PAGE_SIZES,
} from '../../shared/lib/gridPagingConstants';

/** Sort fields with the `columns.common.*` key that labels each one. */
export const SORT_OPTIONS = [
  { value: 'updated_at', labelKey: 'updated' },
  { value: 'created_at', labelKey: 'created' },
  { value: 'title', labelKey: 'title' },
  { value: 'username', labelKey: 'user' },
  { value: 'id', labelKey: 'id' },
] as const;

export const CHAT_HISTORY_SORT_FIELDS = SORT_OPTIONS.map((option) => option.value);
