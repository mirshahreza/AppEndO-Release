/**
 * #203 — the text the assistant writes for a file, in simple Markdown: headings, paragraphs, lists,
 * tables and **bold**. Word, Excel and PDF are all made from these blocks.
 */
export type DocumentBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; rows: string[][] };

const cellsOf = (line: string): string[] => (
  line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim())
);
const isRule = (cells: string[]): boolean => cells.every((cell) => /^:?-+:?$/.test(cell));
const LIST_ITEM = /^\s*(?:([-*•])|(\d+|[۰-۹]+|[٠-٩]+)[.)])\s+(.+)$/;

export const parseDocumentBlocks = (content: string): DocumentBlock[] => {
  const blocks: DocumentBlock[] = [];
  let paragraph: string[] = [];
  const flush = (): void => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  for (const line of content.replace(/\r\n?/g, '\n').split('\n')) {
    const heading = /^\s*(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    const item = LIST_ITEM.exec(line);
    const last = blocks.at(-1);
    if (!line.trim()) flush();
    else if (heading) {
      flush();
      blocks.push({ kind: 'heading', level: Math.min(heading[1]!.length, 3) as 1 | 2 | 3, text: heading[2]! });
    } else if (line.trim().startsWith('|')) {
      const open = paragraph.length === 0 && last?.kind === 'table' ? last : null;
      flush();
      const cells = cellsOf(line);
      if (open) {
        if (!isRule(cells)) open.rows.push(cells);
      } else blocks.push({ kind: 'table', rows: [cells] });
    } else if (item) {
      const ordered = item[1] === undefined;
      const open = paragraph.length === 0 && last?.kind === 'list' && last.ordered === ordered ? last : null;
      flush();
      if (open) open.items.push(item[3]!);
      else blocks.push({ kind: 'list', ordered, items: [item[3]!] });
    } else paragraph.push(line.trim());
  }
  flush();
  return blocks;
};

/** Pieces of a line, with what stands between `**` marked bold. */
export const inlineRuns = (text: string): Array<{ text: string; bold: boolean }> => (
  text.split(/\*\*([^*]+)\*\*/g).map((piece, index) => ({ text: piece, bold: index % 2 === 1 })).filter((run) => run.text)
);

/** Persian, Arabic and Hebrew text runs from right to left. */
export const isRightToLeft = (text: string): boolean => (
  (text.match(/[\u0590-\u08FF\uFB1D-\uFEFC]/g)?.length ?? 0) > (text.match(/[A-Za-z]/g)?.length ?? 0)
);
