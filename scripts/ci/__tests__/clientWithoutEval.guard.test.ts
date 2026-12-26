import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFullCsp } from '../../../src/server/http/contentSecurityPolicy';
import { removeFortuneSheetEval } from '../../vite/fortuneSheetWithoutEval';

/** Run in Node only: the sandbox of user code and the test harness of designer exports. */
const NODE_ONLY = ['src/server/', 'src/core/api/isolate/', 'src/domain/component-designer/bindingParity/'];
/** ajv builds a function from text for each schema. One file of the form library's ajv package holds none of it. */
const AJV_IMPORT = /(?:from|import)\s*\(?\s*['"](?:ajv(?:-formats)?(?:\/[^'"]*)?|@rjsf\/validator-ajv8(?!\/lib\/processRawValidationErrors\.js['"])[^'"]*)['"]/;
const TEXT_TO_CODE = /(?:\bnew\s+Function|(?<![\w.$'"])Function|(?<![\w.$'"])eval)\s*\(/;

const browserSources = (dir = 'src'): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.posix.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === '__tests__' || NODE_ONLY.includes(`${file}/`) ? [] : browserSources(file);
  return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [file] : [];
});

const CORE = 'node_modules/@fortune-sheet/core/dist/index.esm.js';

/** #327 C5 — nothing the browser needs may build code from text. */
describe('client code without unsafe-eval', () => {
  it('is what the content policy asks for', () => {
    expect(buildFullCsp([])).not.toContain('unsafe-eval');
  });

  it('holds for the installed spreadsheet library, with the same rows as before', () => {
    const source = fs.readFileSync(CORE, 'utf8');
    const patched = removeFortuneSheetEval(source);
    expect(patched).not.toMatch(/\bnew Function\(/);

    const insert = (code: string, direction: string, index: number) => {
      const start = code.indexOf('if (direction === "lefttop") {\n      if (index === 0) {');
      const end = code.indexOf('} else {\n    if (cfg.columnlen', start);
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThan(start);
      const d: unknown[] = [['a'], ['b'], ['c']];
      const arr = [[null, { v: 'x"\u2028' }], [1, null]].map((row) => JSON.stringify(row));
      new Function('d', 'arr', 'index', 'direction', code.slice(start, end))(d, arr, index, direction);
      return d;
    };
    for (const [direction, index] of [['lefttop', 0], ['lefttop', 2], ['rightbottom', 0], ['rightbottom', 2]] as const) {
      const rows = insert(patched, direction, index);
      expect(rows).toHaveLength(5);
      expect(rows).toEqual(insert(source, direction, index));
    }
  });

  it('holds for our own browser code', () => {
    const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const files = browserSources().filter((file) => {
      const code = withoutComments(fs.readFileSync(file, 'utf8'));
      return TEXT_TO_CODE.test(code) || AJV_IMPORT.test(code);
    });
    expect(files).toEqual([]);
  });

  it('stops the build when the library changed', () => {
    expect(() => removeFortuneSheetEval('var d = [];')).toThrow('changed');
  });

  it('turns the zod compiler off before any module runs', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    const setting = html.indexOf('__zod_globalConfig = { jitless: true }');
    expect(setting).toBeGreaterThan(0);
    expect(setting).toBeLessThan(html.indexOf('<script type="module"'));
  });
});
