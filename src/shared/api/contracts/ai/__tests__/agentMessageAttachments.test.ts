import { describe, expect, it } from 'vitest';
import {
  extractEmbeddedDataImageUrls,
  parseMessageAttachments,
  resolveChatMessageDisplayContent,
} from '../agentMessageAttachments';

const FILE_ID = '0b6f3c1e-7d2a-4c5b-9e8f-1a2b3c4d5e6f';

describe('agentMessageAttachments', () => {
  it('#31 keeps File Store references and derives the kind from the file type', () => {
    expect(parseMessageAttachments([
      { fileId: FILE_ID, name: 'clip.mp3', mimeType: 'audio/mpeg', kind: 'image', size: 10 },
      { fileId: FILE_ID, name: 'notes.md', mimeType: 'text/markdown', size: 4 },
    ])).toEqual([
      { fileId: FILE_ID, name: 'clip.mp3', mimeType: 'audio/mpeg', kind: 'audio', size: 10 },
      { fileId: FILE_ID, name: 'notes.md', mimeType: 'text/markdown', kind: 'file', size: 4 },
    ]);
  });

  it('#31 drops base64 previews, unknown ids and types a message cannot carry', () => {
    expect(parseMessageAttachments([
      { id: 'att-1', name: 'photo.png', mimeType: 'image/png', kind: 'image', previewUrl: 'data:image/png;base64,abc', size: 3 },
      { fileId: 'not-a-reference', name: 'a.png', mimeType: 'image/png', size: 1 },
      { fileId: FILE_ID, name: 'page.svg', mimeType: 'image/svg+xml', size: 1 },
      { fileId: FILE_ID, name: 'photo.png', mimeType: 'image/png', size: 1, previewUrl: 'data:image/png;base64,abc' },
    ])).toEqual([{ fileId: FILE_ID, name: 'photo.png', mimeType: 'image/png', kind: 'image', size: 1 }]);
    expect(parseMessageAttachments('nope')).toBeUndefined();
  });

  it('strips raw data image urls from display content', () => {
    const content = `data:image/png;base64,${'A'.repeat(120_000)}`;

    expect(resolveChatMessageDisplayContent(content)).toBe('');
  });

  it('strips incomplete image markdown from display content', () => {
    const content = `![photo.png](data:image/png;base64,${'A'.repeat(120_000)}`;

    expect(resolveChatMessageDisplayContent(content)).toBe('');
  });

  it('strips and extracts wrapped base64 image payloads', () => {
    const wrappedPayload = `${'A'.repeat(76)}\n${'B'.repeat(76)}\n${'C'.repeat(76)}`;
    const content = `![photo.png](data:image/png;base64,${wrappedPayload})`;

    expect(resolveChatMessageDisplayContent(content)).toBe('');
    expect(extractEmbeddedDataImageUrls(content)).toEqual([
      `data:image/png;base64,${'A'.repeat(76)}${'B'.repeat(76)}${'C'.repeat(76)}`,
    ]);
  });

  it('does not strip ordinary text after a short data image url', () => {
    const content = 'data:image/png;base64,abc\nhello world';

    expect(resolveChatMessageDisplayContent(content)).toBe('hello world');
  });
});
