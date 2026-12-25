import { readXlsx, XlsxReadError, type XlsxFailure } from '../../../services/documents/xlsxReader';

/**
 * First sheet of an Excel file as row objects, keyed by the first row.
 * Complements client-side CSV parsing in `csvExcelImport.ts`.
 */

/** Characters and cells of one import. */
const IMPORT_BUDGET = 20_000_000;
/** Every row gets every column, so a wide first row counts once per row. */
const IMPORT_MAX_CELLS = 2_000_000;

const TOO_LARGE = 'The Excel file is too large to import.';
const FAILURES: Readonly<Record<XlsxFailure, string>> = {
  notExcel: 'This is not an Excel (.xlsx) file.',
  damaged: 'The Excel file could not be read: it is damaged or protected by a password.',
  tooHeavy: TOO_LARGE,
};

export const parseXlsxBufferToRows = async (buffer: Buffer): Promise<Record<string, string>[]> => {
  const { sheets, isCut } = await readXlsx(buffer, { budget: IMPORT_BUDGET, maxSheets: 1 }).catch((error: unknown) => {
    throw error instanceof XlsxReadError ? new Error(FAILURES[error.reason]) : error;
  });
  if (isCut) throw new Error(TOO_LARGE);

  const [headerRow, ...dataRows] = sheets[0]?.rows ?? [];
  if (!headerRow) return [];
  if (headerRow.length * dataRows.length > IMPORT_MAX_CELLS) throw new Error(TOO_LARGE);

  const headers = headerRow.map((header, index) => header.trim() || `column_${index + 1}`);
  return dataRows.map((cells) => (
    Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? '']))
  ));
};
