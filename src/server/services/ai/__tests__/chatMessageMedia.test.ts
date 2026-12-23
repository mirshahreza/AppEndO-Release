import { describe, expect, it, vi } from 'vitest';
import type { AgentMessageAttachment } from '../../../../shared/api/contracts/ai/agentMessageAttachments';

const files: Record<string, { ownerUserId: number; name: string; mimeType: string; bytes: Buffer }> = {
  'aaaaaaaa-0000-4000-8000-000000000001': { ownerUserId: 7, name: 'photo.png', mimeType: 'image/png', bytes: Buffer.from([1, 2, 3]) },
  'aaaaaaaa-0000-4000-8000-000000000002': { ownerUserId: 7, name: 'notes.md', mimeType: 'text/markdown', bytes: Buffer.from('# Notes') },
  'aaaaaaaa-0000-4000-8000-000000000003': { ownerUserId: 7, name: 'spec.pdf', mimeType: 'application/pdf', bytes: Buffer.from('%PDF') },
};

vi.mock('../../files/fileStore.service', () => ({
  findStoredFileForUser: async (fileKey: string, userId: number) => {
    const file = files[fileKey];
    return file && file.ownerUserId === userId
      ? { fileKey, ownerUserId: userId, name: file.name, mimeType: file.mimeType, sizeBytes: file.bytes.byteLength, sha256: '', storageKey: fileKey, purpose: 'chat', createdAt: null }
      : null;
  },
  readStoredFileBytes: async (record: { fileKey: string }) => files[record.fileKey]!.bytes,
}));

const { writeDocument } = await import('../../documents/documentWriter');
const { resolveMessagesFiles, withFilesText } = await import('../chatMessageMedia');

const ref = (id: string, kind: AgentMessageAttachment['kind'], mimeType: string, name: string): AgentMessageAttachment => ({
  fileId: `aaaaaaaa-0000-4000-8000-00000000000${id}`, name, mimeType, kind, size: 3,
});

describe('#31 message files at the model boundary', () => {
  it('sends images and PDFs as media to a vision model and text files as text', async () => {
    const [resolved] = await resolveMessagesFiles([{ attachments: [
      ref('1', 'image', 'image/png', 'photo.png'),
      ref('2', 'file', 'text/markdown', 'notes.md'),
      ref('3', 'file', 'application/pdf', 'spec.pdf'),
    ] }], 7, { vision: true });

    expect(resolved!.media.map((part) => [part.kind, part.mediaType, part.name, Array.from(part.data).length])).toEqual([
      ['image', 'image/png', 'photo.png', 3],
      ['file', 'application/pdf', 'spec.pdf', 4],
    ]);
    expect(resolved!.text).toContain('[Attached file: notes.md]\n```\n# Notes\n```');
    expect(withFilesText('look', resolved!)).toMatch(/^look\n\n\[Attached file: notes\.md\]/);
  });

  it('writes a note, not the bytes, when the model cannot take the file or the user may not read it', async () => {
    const [resolved] = await resolveMessagesFiles([{ attachments: [
      ref('1', 'image', 'image/png', 'photo.png'),
      ref('4', 'audio', 'audio/mpeg', 'clip.mp3'),
    ] }], 7, { vision: false });
    expect(resolved!.media).toEqual([]);
    expect(resolved!.text).toContain('[Attached image: photo.png (image/png, 1 KB). The selected model cannot read images');
    expect(resolved!.text).toContain('[Attached audio: clip.mp3');

    const [other] = await resolveMessagesFiles([{ attachments: [ref('1', 'image', 'image/png', 'photo.png')] }], 8, { vision: true });
    expect(other!.media).toEqual([]);
    expect(other!.text).toContain('no longer available');
  });

  it('reads a Word file as text for every model, and says when it cannot be read', async () => {
    const { bytes, mimeType } = await writeDocument('docx', 'Plan', 'Meet on **Monday**.');
    files['aaaaaaaa-0000-4000-8000-000000000005'] = { ownerUserId: 7, name: 'plan.docx', mimeType, bytes };
    files['aaaaaaaa-0000-4000-8000-000000000006'] = { ownerUserId: 7, name: 'bad.docx', mimeType, bytes: Buffer.from('x') };
    const [resolved] = await resolveMessagesFiles([{ attachments: [ref('5', 'file', mimeType, 'plan.docx'), ref('6', 'file', mimeType, 'bad.docx')] }], 7, { vision: false });
    expect(resolved!.media).toEqual([]);
    expect(resolved!.text).toContain('[Attached file: plan.docx]\n```\n# Plan\nMeet on Monday.\n```');
    expect(resolved!.text).toMatch(/bad\.docx.*could not be read/);
  });

  it('leaves messages without files alone', async () => {
    expect(await resolveMessagesFiles([{}, { attachments: [] }], 7, { vision: true })).toEqual([null, null]);
    expect(withFilesText('hi', null)).toBe('hi');
  });
});
