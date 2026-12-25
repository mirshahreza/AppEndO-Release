import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MONACO_VERSION, MONACO_VS_PATH } from '../../../src/shared/ui/monacoAssets';
import { listMonacoFiles } from '../../vite/monacoAssetsPlugin';

const LOADER = 'src/shared/ui/monacoEditorReactLoader.ts';

const listSources = (directory: string): string[] => (
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : listSources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  })
);

/** #327 C1 — `@monaco-editor/react` loads the editor from a public CDN unless its loader is told not to. */
describe('Monaco editor files', () => {
  it('are served by this app, at the installed version', () => {
    const installed = JSON.parse(fs.readFileSync('node_modules/monaco-editor/package.json', 'utf8')) as { version: string };
    expect(MONACO_VERSION).toBe(installed.version);
    expect(MONACO_VS_PATH.startsWith('/assets/')).toBe(true);
    const files = listMonacoFiles(path.resolve('node_modules/monaco-editor/min/vs'));
    expect(files).toEqual(expect.arrayContaining(['loader.js', 'editor/editor.main.js', 'editor/editor.main.css']));
    expect(files.filter((file) => file.startsWith('assets/editor.worker-'))).toHaveLength(1);
  });

  it('are reached only through the loader that sets that address', () => {
    const offenders = listSources(path.resolve('src'))
      .map((file) => ({ file: path.relative(process.cwd(), file).replace(/\\/g, '/'), text: fs.readFileSync(file, 'utf8') }))
      .filter(({ file, text }) => (
        /jsdelivr|unpkg\.com|cdnjs/.test(text)
        || (file !== LOADER && /import\(\s*['"]@monaco-editor\/react['"]|import (?!type\b)[^;]*from ['"]@monaco-editor\/react['"]/.test(text))
      ))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });
});
