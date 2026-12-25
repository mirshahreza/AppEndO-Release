import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const created: Array<{ storageKey: string }> = [];
vi.mock('../../../domain/direct-messages/directMessageSequelizeModels', () => ({
  getDirectMessageAttachmentModel: () => ({
    create: async (row: { storageKey: string }) => {
      created.push(row);
      return { ...row, id: 'a1', get: () => row, toJSON: () => row };
    },
  }),
}));

import { readDirectMessageAttachmentFile, stageDirectMessageAttachments } from '../directMessageAttachment.service';

describe('direct message attachment paths (#327)', () => {
  beforeEach(() => {
    created.length = 0;
    vi.restoreAllMocks();
  });

  it('keeps a staged file in the attachments folder whatever the session key is', async () => {
    vi.spyOn(fs, 'mkdir').mockResolvedValue(undefined);
    const write = vi.spyOn(fs, 'writeFile').mockResolvedValue(undefined);
    await stageDirectMessageAttachments([{
      fileName: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x'), uploadedByUserId: 1,
      stagedSessionKey: '../../../../outside',
      policy: {
        allowAttachments: true, maxAttachmentsPerMessage: 1, maxAttachmentSizeBytes: 10,
        allowedAttachmentMimeTypes: ['text/plain'],
      } as never,
    }]).catch(() => undefined);
    expect(write).toHaveBeenCalledTimes(1);
    expect(created[0].storageKey.split(path.sep)).toHaveLength(3);
    expect(created[0].storageKey).not.toContain('..');
  });

  it('refuses to read a key that leaves the folder', async () => {
    const read = vi.spyOn(fs, 'readFile');
    await expect(readDirectMessageAttachmentFile('../../settings.json')).rejects.toThrow('invalid');
    expect(read).not.toHaveBeenCalled();
  });
});
