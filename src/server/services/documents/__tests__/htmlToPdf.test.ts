import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pdfBrowserArgs } from '../htmlToPdf';

describe('#203 the browser that prints a PDF', () => {
  const args = (isRoot: boolean) => pdfBrowserArgs('/tmp/x', path.resolve('/tmp/x/page.html'), '/tmp/x/page.pdf', isRoot);

  it('drops its sandbox only as root, where it would not start', () => {
    expect(args(true)).toContain('--no-sandbox');
    expect(args(false)).not.toContain('--no-sandbox');
  });
});
