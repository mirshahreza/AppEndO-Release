import { redactSecretsInText, sanitizeClientPayloadForLog } from './httpLogging';
import { requestLogPath } from './requestLogPath';

type LogRow = { context: string; message: string; metaJson: string | null };

const cleanMessage = (row: LogRow): string => {
  const request = row.context === 'HTTP' ? /^([A-Z]+) (\/\S*)$/.exec(row.message) : null;
  return request ? `${request[1]} ${requestLogPath(request[2]!)}` : redactSecretsInText(row.message);
};

const cleanMeta = (row: LogRow): string | null => {
  if (!row.metaJson) return row.metaJson;
  try {
    const meta = JSON.parse(row.metaJson) as unknown;
    // The text of a mail that could not be sent holds its link or code.
    if (row.context === 'EmailService' && meta && typeof meta === 'object') delete (meta as Record<string, unknown>).text;
    return JSON.stringify(sanitizeClientPayloadForLog(meta).sanitized);
  } catch {
    return redactSecretsInText(row.metaJson);
  }
};

/** The stored log row without its secrets, or null when it has none. */
export const redactLogRow = (row: LogRow): { message: string; metaJson: string | null } | null => {
  const next = { message: cleanMessage(row), metaJson: cleanMeta(row) };
  return next.message === row.message && next.metaJson === row.metaJson ? null : next;
};
