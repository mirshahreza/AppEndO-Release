import { DataSourceType, type DataSourceFormState } from '../../shared/api/contracts/data-sources/types';

type DataSourceSortField = 'name' | 'type' | 'created_at' | 'updated_at' | 'status';

export const TEST_REQUEST_TIMEOUT_MS = 8000;

export { DEFAULT_GRID_PAGE_SIZE as DEFAULT_PAGE_SIZE, GRID_PAGE_SIZES as PAGE_SIZES } from '../../shared/lib/gridPagingConstants';

/** `labelKey` is a `columns.common.*` suffix (see `columnCommonKey`). */
const SORT_OPTIONS: ReadonlyArray<{ value: DataSourceSortField; labelKey: string }> = [
  { value: 'name', labelKey: 'name' },
  { value: 'type', labelKey: 'type' },
  { value: 'status', labelKey: 'status' },
  { value: 'created_at', labelKey: 'created' },
  { value: 'updated_at', labelKey: 'updated' },
];

const DATA_SOURCE_SORT_FIELDS = SORT_OPTIONS.map((option) => option.value);

export const DEFAULT_FORM: DataSourceFormState = {
  name: '',
  type: DataSourceType.SQL_SERVER,
  host: 'localhost',
  port: 1433,
  database: 'AppEnd',
  username: '',
  password: '',
  encrypt: true,
  trustServerCertificate: true,
  pooling: false,
  optionsJson: '',
};
