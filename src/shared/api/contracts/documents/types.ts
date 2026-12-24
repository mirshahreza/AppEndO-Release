/**
 * #203 — documents people keep in the app so the assistant can find and read them, and files the
 * assistant makes. `personal`: its owner only. `organization`: everyone signed in, or the chosen roles.
 */
export type DocumentScope = 'personal' | 'organization';

const MB = 1024 * 1024;
export const DOCUMENT_MAX_BYTES = 10 * MB;
export const DOCUMENT_MAX_PERSONAL = 200;
export const DOCUMENT_MAX_ORGANIZATION = 500;
/** Longer text is cut; the document then says so. */
export const DOCUMENT_MAX_TEXT_CHARS = 300_000;
/** One part of a document as the assistant reads it. */
export const DOCUMENT_PART_CHARS = 12_000;
export const DOCUMENT_CONTENT_MAX_CHARS = 60_000;

export const WORD_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const EXCEL_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PDF_MIME_TYPE = 'application/pdf';

/** Files whose text the app can read, by extension. */
export const READABLE_DOCUMENT_TYPES: Readonly<Record<string, string>> = {
  docx: WORD_MIME_TYPE,
  xlsx: EXCEL_MIME_TYPE,
  pdf: PDF_MIME_TYPE,
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
};
export const DOCUMENT_ACCEPT = Object.keys(READABLE_DOCUMENT_TYPES).map((extension) => `.${extension}`).join(',');

export const DOCUMENT_FORMATS = ['docx', 'xlsx', 'pdf'] as const;
export type DocumentFormat = typeof DOCUMENT_FORMATS[number];

export type DocumentRecord = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  scope: DocumentScope;
  /** Who may read an organization document; null: everyone signed in. Only an admin sees it. */
  roles?: string[] | null;
  /** The text was longer than the app keeps, so its end cannot be found or read. */
  isCut: boolean;
  canDelete: boolean;
  createdAt: string;
  /** Where the file is downloaded, for whoever may read it. */
  url: string;
};

export type DocumentSearchHit = Pick<DocumentRecord, 'id' | 'title' | 'scope' | 'url'> & {
  /** The part the excerpt is from, to read more of it. */
  part: number;
  excerpt: string;
};

export const documentUrl = (id: string): string => `/api/documents/${encodeURIComponent(id)}/content`;
