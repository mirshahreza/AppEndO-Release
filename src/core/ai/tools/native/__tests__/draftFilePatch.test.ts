import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { executeDraftFilePatch } from '../draftFilePatch';
import { clearAgentDrafts, getAgentDraft, listAgentDrafts } from '../agentDraftStore';
import { executeReadFile } from '../readFile';

describe('executeDraftFilePatch fast-apply (C.5)', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-draft-patch-'));
  // #201 — a writable (product) path: the platform core is refused by the guard.
  const relPath = 'products/__endo_test__/draft-patch.ts';
  const absPath = path.join(process.cwd(), relPath);

  afterEach(() => {
    clearAgentDrafts();
    fs.rmSync(path.dirname(absPath), { recursive: true, force: true });
  });

  it('refuses drafts to the platform core (#201 hard rule)', async () => {
    const result = await executeDraftFilePatch({ path: 'src/core/ai/constants.ts', content: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('platform_core_write_denied');
  });

  it('applies fast-apply patch blocks to an existing file', async () => {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, 'export const value = 1;\n', 'utf8');

    const patch = [
      '<<<<<<< ORIGINAL',
      'export const value = 1;',
      '=======',
      'export const value = 2;',
      '>>>>>>> UPDATED',
    ].join('\n');

    const result = await executeDraftFilePatch({ path: relPath, patch });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data?.patchMode).toBe('fast_apply');
      expect(result.data?.blockCount).toBe(1);
      const draft = getAgentDraft(String(result.data?.draftId));
      expect(draft?.kind).toBe('file_patch');
      if (draft?.kind === 'file_patch') {
        expect(draft.diffZones).toEqual([{ startLine: 1, endLine: 1 }]);
      }
    }
  });

  it('rejects full content for large existing files', async () => {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const lines = Array.from({ length: 90 }, (_, index) => `const line${index} = ${index};`).join('\n');
    fs.writeFileSync(absPath, `${lines}\n`, 'utf8');

    const result = await executeDraftFilePatch({
      path: relPath,
      content: `${lines}\nconst extra = true;\n`,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('prefer_fast_apply_patch');
    }
  });

  it('stacks a second edit on the pending draft instead of overwriting it (#201)', async () => {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, 'export const a = 1;\nexport const b = 1;\n', 'utf8');
    const block = (from: string, to: string) => ['<<<<<<< ORIGINAL', from, '=======', to, '>>>>>>> UPDATED'].join('\n');

    const first = await executeDraftFilePatch({ path: relPath, patch: block('export const a = 1;', 'export const a = 2;') });
    const second = await executeDraftFilePatch({ path: relPath, patch: block('export const b = 1;', 'export const b = 2;') });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.data?.draftId).toBe(first.data?.draftId);
    expect(second.data?.stackedOnPendingDraft).toBe(true);

    const fileDrafts = listAgentDrafts().filter((draft) => draft.kind === 'file_patch');
    expect(fileDrafts).toHaveLength(1);
    const draft = fileDrafts[0];
    if (draft?.kind !== 'file_patch') throw new Error('expected file draft');
    expect(draft.content).toBe('export const a = 2;\nexport const b = 2;\n');
    expect(draft.beforeContent).toBe('export const a = 1;\nexport const b = 1;\n');
    // The disk file is untouched.
    expect(fs.readFileSync(absPath, 'utf8')).toBe('export const a = 1;\nexport const b = 1;\n');
  });

  it('read_file returns the pending draft content (#201)', async () => {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, 'export const value = 1;\n', 'utf8');
    await executeDraftFilePatch({
      path: relPath,
      patch: ['<<<<<<< ORIGINAL', 'export const value = 1;', '=======', 'export const value = 9;', '>>>>>>> UPDATED'].join('\n'),
    });
    const read = await executeReadFile({ path: relPath });
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.data.fromPendingDraft).toBe(true);
      expect(read.data.content).toContain('export const value = 9;');
    }
  });
});
