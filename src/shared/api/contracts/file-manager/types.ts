export type FileManagerScope = 'workspace' | 'project';

export type FileManagerEntryKind = 'file' | 'directory';

export type FileManagerEntry = {
  name: string;
  path: string;
  kind: FileManagerEntryKind;
  sizeBytes: number | null;
  modifiedAt: string | null;
  extension: string | null;
};

export type FileManagerStorageRoot = {
  id: string;
  slug: string;
  label: string;
  relativePath: string;
  sortOrder: number;
  enabled: boolean;
  note: string | null;
};

export type FileManagerConfig = {
  defaultScope: FileManagerScope;
  workspaceDir: string;
  workspaceExists: boolean;
  projectRootLabel: string;
  /** False on a node without the building tools (#316). */
  projectScopeAvailable: boolean;
  storageRoots: FileManagerStorageRoot[];
};

export type FileManagerContentKind = 'text' | 'image' | 'binary' | 'directory' | 'empty';

export type FileManagerContent = {
  path: string;
  kind: FileManagerContentKind;
  mimeType: string | null;
  sizeBytes: number;
  encoding: 'utf8' | 'base64' | null;
  content: string | null;
  language: string | null;
  modifiedAt: string | null;
  truncated: boolean;
};

type FileManagerCreateEntryRequest = {
  parentPath: string;
  name: string;
  scope: FileManagerScope;
};

type FileManagerRenameRequest = {
  path: string;
  newName: string;
  scope: FileManagerScope;
};

type FileManagerMoveRequest = {
  path: string;
  destinationParentPath: string;
  scope: FileManagerScope;
  overwrite?: boolean;
};

export const FILE_MANAGER_DESTINATION_EXISTS_ERROR = 'An entry with that name already exists in the destination folder.';

type FileManagerWriteRequest = {
  path: string;
  content: string;
  scope: FileManagerScope;
};

type FileManagerDeleteRequest = {
  path: string;
  scope: FileManagerScope;
  recursive?: boolean;
};

type FileManagerEmptyFolderRequest = {
  path: string;
  scope: FileManagerScope;
};

export type FileManagerEmptyFolderResult = {
  path: string;
  removedEntries: number;
};

type FileManagerExtractRequest = {
  path: string;
  scope: FileManagerScope;
};

export type FileManagerExtractResult = {
  path: string;
  targetPath: string;
  extractedEntries: number;
};

export type FileManagerUploadSkipped = {
  name: string;
  reason: string;
};

export type FileManagerUploadResult = {
  parentPath: string;
  uploaded: FileManagerEntry[];
  skipped: FileManagerUploadSkipped[];
};

export type FileManagerSearchHit = {
  path: string;
  name: string;
  kind: FileManagerEntryKind;
};

export type FileManagerSearchResult = {
  query: string;
  scope: FileManagerScope;
  results: FileManagerSearchHit[];
  truncated: boolean;
};

type FileManagerListQuery = {
  path?: string;
  scope?: FileManagerScope;
};

export type FileManagerZipEntryKind = 'file' | 'directory';

export type FileManagerZipEntry = {
  name: string;
  path: string;
  kind: FileManagerZipEntryKind;
  sizeBytes: number;
  compressedSizeBytes: number;
  children?: FileManagerZipEntry[];
};

export type FileManagerZipEntriesResult = {
  archivePath: string;
  archiveSizeBytes: number;
  entryCount: number;
  entries: FileManagerZipEntry[];
};

export type FileManagerZipArchiveRequest = {
  archivePath: string;
  scope: FileManagerScope;
};

type FileManagerZipEntryRequest = FileManagerZipArchiveRequest & {
  entryPath: string;
};

export type FileManagerZipContent = {
  archivePath: string;
  entryPath: string;
  kind: FileManagerContentKind;
  mimeType: string | null;
  sizeBytes: number;
  encoding: 'utf8' | 'base64' | null;
  content: string | null;
  language: string | null;
  truncated: boolean;
};

type FileManagerZipWriteRequest = FileManagerZipEntryRequest & {
  content: string;
};

type FileManagerZipMoveRequest = FileManagerZipEntryRequest & {
  destinationParentPath: string;
  overwrite?: boolean;
};

type FileManagerZipRenameRequest = FileManagerZipEntryRequest & {
  newName: string;
};

export type FileManagerZipCreateEntryRequest = FileManagerZipArchiveRequest & {
  parentPath: string;
  name: string;
};

export type FileManagerZipImportRequest = FileManagerZipArchiveRequest & {
  destinationParentPath: string;
  sourcePath: string;
  overwrite?: boolean;
};

export type FileManagerZipUploadSkipped = {
  name: string;
  reason: string;
};

export type FileManagerZipUploadResult = {
  archivePath: string;
  destinationParentPath: string;
  uploaded: FileManagerZipEntry[];
  skipped: FileManagerZipUploadSkipped[];
};
