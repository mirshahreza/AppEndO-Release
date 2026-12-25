import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ dir: '' }));
vi.mock('../../../../core/runtime/runtimePaths', async (original) => {
  const actual = await original<typeof import('../../../../core/runtime/runtimePaths')>();
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  holder.dir = mkdtempSync(join(tmpdir(), 'appendo-feedback-'));
  return { ...actual, runtimeDirs: { ...actual.runtimeDirs, feedbackAttachments: join(holder.dir, 'attachments') } };
});

const repository = vi.hoisted(() => ({
  createAttachment: vi.fn(),
  findUnlinkedAttachments: vi.fn(),
  linkAttachments: vi.fn(),
  findAbandonedAttachments: vi.fn(),
  deleteUnlinkedAttachment: vi.fn(),
}));
vi.mock('../../../domain/feedback/feedbackRepository', () => ({ feedbackRepository: repository }));

import {
  linkAttachmentsToMessage,
  readAttachmentFile,
  stageFeedbackAttachments,
  sweepAbandonedFeedbackAttachments,
} from '../feedbackAttachment.service';
import type { PlatformFeedbackPolicy } from '../../../../shared/api/contracts/feedback/types';

const policy = {
  allowAttachments: true, maxAttachmentsPerMessage: 3, maxAttachmentSizeBytes: 1000, allowedAttachmentMimeTypes: ['image/png'],
} as unknown as PlatformFeedbackPolicy;

const stage = (stagedSessionKey: string) => stageFeedbackAttachments([{
  fileName: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x'), uploadedByUserId: null, stagedSessionKey, policy,
}]);

describe('feedback attachments (#327 R8)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    repository.findAbandonedAttachments.mockResolvedValue([]);
    repository.createAttachment.mockImplementation(async (data: object) => ({ id: 1n, createdAt: new Date(), ...data }));
  });
  afterAll(() => { fs.rmSync(holder.dir, { recursive: true, force: true }); });

  it('writes inside its folder whatever the session header says', async () => {
    for (const key of ['../../../outside', '..\\..\\outside', 'C:\\outside', '/outside', 'normal-key']) {
      await stage(key);
      const { storageKey, stagedSessionKey } = repository.createAttachment.mock.calls.at(-1)![0] as { storageKey: string; stagedSessionKey: string };
      expect(stagedSessionKey).toBe(key);
      expect(storageKey).toMatch(/^staged[\\/][0-9a-f]{32}[\\/][0-9a-f-]{36}-a\.png$/);
      expect((await readAttachmentFile(storageKey)).toString()).toBe('x');
    }
    expect(fs.readdirSync(holder.dir)).toEqual(['attachments']);
  });

  it('reads nothing outside its folder', async () => {
    fs.writeFileSync(path.join(holder.dir, 'secret.txt'), 'secret');
    await expect(readAttachmentFile('../secret.txt')).rejects.toMatchObject({ code: 'FEEDBACK_ATTACHMENT_INVALID' });
    await expect(readAttachmentFile(path.join(os.tmpdir(), 'x'))).rejects.toMatchObject({ code: 'FEEDBACK_ATTACHMENT_INVALID' });
  });

  it('gives a file only to the user or the session that uploaded it', async () => {
    const link = (row: { uploadedByUserId: bigint | null }, uploaderUserId: number | null, stagedSessionKey: string | null) => {
      repository.findUnlinkedAttachments.mockResolvedValue([{ id: 1n, stagedSessionKey: 's1', ...row }]);
      return linkAttachmentsToMessage({ attachmentIds: ['1'], feedbackId: 1n, messageId: 1n, stagedSessionKey, uploaderUserId });
    };
    await expect(link({ uploadedByUserId: null }, 7, null)).rejects.toMatchObject({ code: 'FEEDBACK_ATTACHMENT_FORBIDDEN' });
    await expect(link({ uploadedByUserId: 8n }, 7, 's1')).rejects.toMatchObject({ code: 'FEEDBACK_ATTACHMENT_FORBIDDEN' });
    await expect(link({ uploadedByUserId: 8n }, null, '')).rejects.toMatchObject({ code: 'FEEDBACK_ATTACHMENT_FORBIDDEN' });
    await expect(link({ uploadedByUserId: 7n }, 7, '')).resolves.toBeUndefined();
    await expect(link({ uploadedByUserId: null }, null, 's1')).resolves.toBeUndefined();
    await expect(link({ uploadedByUserId: null }, 7, 's1')).resolves.toBeUndefined();
  });

  it('removes files that were never sent, at most once an hour', async () => {
    await stage('abandoned');
    const { storageKey } = repository.createAttachment.mock.calls.at(-1)![0] as { storageKey: string };
    repository.findAbandonedAttachments.mockResolvedValue([{ id: 1n, storageKey }, { id: 2n, storageKey: '../secret.txt' }, { id: 3n, storageKey: 'staged/taken' }]);
    repository.deleteUnlinkedAttachment.mockImplementation(async (id: bigint) => id !== 3n);
    const later = Date.now() + 2 * 60 * 60 * 1000;
    expect(await sweepAbandonedFeedbackAttachments(later)).toBe(2);
    await expect(readAttachmentFile(storageKey)).rejects.toThrow();
    expect(fs.existsSync(path.join(holder.dir, 'secret.txt'))).toBe(true);
    expect(await sweepAbandonedFeedbackAttachments(later + 1000)).toBe(0);
  });
});
