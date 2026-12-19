/** Split newline-separated cell values into trimmed display lines (grid rich cells). */
export const splitGridNewlineCellLines = (raw: unknown): string[] => {
  const text = String(raw ?? '').trim();
  if (!text) {
    return [];
  }
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
};