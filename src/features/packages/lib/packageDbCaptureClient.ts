import { apiGet, apiPost } from '../../../shared/api/client';

export type CapturableSqlFile = {
  path: string;
  sizeBytes: number;
  modifiedAt: string;
};

export async function fetchCapturableSqlFiles(): Promise<CapturableSqlFile[]> {
  const { data, response } = await apiGet<{
    success?: boolean;
    error?: string;
    files?: CapturableSqlFile[];
  }>('/api/packages/builder/sql-files');

  if (!response.ok || !data?.success || !Array.isArray(data.files)) {
    throw new Error(data?.error || 'Failed to list SQL files.');
  }

  return data.files;
}

export async function fetchCapturableSqlFileContent(relativePath: string): Promise<string> {
  const { data, response } = await apiGet<{
    success?: boolean;
    error?: string;
    content?: string;
  }>(`/api/packages/builder/sql-files/content?path=${encodeURIComponent(relativePath)}`);

  if (!response.ok || !data?.success || typeof data.content !== 'string') {
    throw new Error(data?.error || `Failed to read SQL file "${relativePath}".`);
  }

  return data.content;
}

type CaptureSeedInsertsInput = {
  dataSourceId: string;
  tableName: string;
  relatedTables?: string[];
  where?: string;
  orderBy?: string;
  limit?: number;
  includeBinary?: boolean;
  includeDescendants?: boolean;
  parentColumn?: string;
};

export type CaptureSeedBlob = {
  entry: string;
  table: string;
  column: string;
  key: Record<string, string>;
  contentBase64: string;
  byteLength: number;
};

export type CaptureHidRow = {
  id: string;
  parentId: string | null;
  title: string;
};

type CaptureSeedInsertsResult = {
  installSql: string;
  uninstallSql: string;
  rowCount: number;
  columns: string[];
  tables: string[];
  blobs: CaptureSeedBlob[];
  hidRows: CaptureHidRow[];
  warnings: string[];
};

export async function captureSeedInserts(
  input: CaptureSeedInsertsInput,
): Promise<CaptureSeedInsertsResult> {
  const { data, response } = await apiPost<{
    success?: boolean;
    error?: string;
    installSql?: string;
    uninstallSql?: string;
    rowCount?: number;
    columns?: string[];
    tables?: string[];
    blobs?: CaptureSeedBlob[];
    hidRows?: CaptureHidRow[];
    warnings?: string[];
  }>('/api/packages/builder/db-capture/seed', input);

  if (!response.ok || !data?.success || typeof data.installSql !== 'string') {
    throw new Error(data?.error || 'Failed to capture seed data.');
  }

  return {
    installSql: data.installSql,
    uninstallSql: data.uninstallSql ?? '',
    rowCount: data.rowCount ?? 0,
    columns: data.columns ?? [],
    tables: data.tables ?? [],
    blobs: data.blobs ?? [],
    hidRows: data.hidRows ?? [],
    warnings: data.warnings ?? [],
  };
}
