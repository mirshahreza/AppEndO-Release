import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { logger } from '../../../core/logging/Logger';
import { runtimeDirs } from '../../../core/runtime/runtimePaths';
import { feedbackRepository } from '../../domain/feedback/feedbackRepository';
import type { PlatformFeedbackPolicy } from '../../../shared/api/contracts/feedback/types';

const FEEDBACK_ATTACHMENTS_DIR = runtimeDirs.feedbackAttachments;

export class FeedbackAttachmentError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'FeedbackAttachmentError';
  }
}

const ensureDir = async (dirPath: string) => {
  await fs.mkdir(dirPath, { recursive: true });
};

/**
 * The session key is a header anyone can send, so it never names a folder itself: `../..` in it would
 * write outside the attachments folder.
 */
const stagedFolder = (stagedSessionKey: string): string => (
  crypto.createHash('sha256').update(stagedSessionKey).digest('hex').slice(0, 32)
);

/** The file of a storage key, which must be inside the attachments folder. */
const resolveStorageKey = (storageKey: string): string => {
  const root = path.resolve(FEEDBACK_ATTACHMENTS_DIR);
  const target = path.resolve(root, storageKey);
  if (!target.startsWith(`${root}${path.sep}`)) {
    throw new FeedbackAttachmentError('FEEDBACK_ATTACHMENT_INVALID', 'One or more attachments are invalid.');
  }
  return target;
};

/** A file whose message was never sent is kept this long. */
const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 60 * 1000;
const SWEEP_BATCH = 500;
let lastSweepAt = 0;

/** Removes files that were uploaded but never sent. Runs with an upload, at most once an hour. */
export const sweepAbandonedFeedbackAttachments = async (now = Date.now()): Promise<number> => {
  if (now - lastSweepAt < SWEEP_EVERY_MS) return 0;
  lastSweepAt = now;
  const rows = await feedbackRepository.findAbandonedAttachments(new Date(now - ABANDONED_AFTER_MS), SWEEP_BATCH);
  let removed = 0;
  for (const row of rows) {
    // The row goes first, and only while no message has it: a message sent now keeps its file.
    if (!await feedbackRepository.deleteUnlinkedAttachment(row.id)) continue;
    removed += 1;
    try {
      await fs.rm(resolveStorageKey(row.storageKey), { force: true });
    } catch (error) {
      logger.warn('Feedback', `Could not remove abandoned attachment ${row.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return removed;
};

const sanitizeFileName = (fileName: string): string =>
  fileName.replace(/[^\w.\-() ]+/g, '_').slice(0, 200) || 'attachment';

type StageAttachmentInput = {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  uploadedByUserId: number | null;
  stagedSessionKey: string;
  policy: PlatformFeedbackPolicy;
};

export const stageFeedbackAttachments = async (
  files: StageAttachmentInput[],
): Promise<Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string }>> => {
  if (!files.length) return [];
  const policy = files[0]?.policy;
  if (!policy?.allowAttachments) {
    throw new FeedbackAttachmentError('FEEDBACK_ATTACHMENTS_DISABLED', 'File attachments are disabled.');
  }
  if (files.length > policy.maxAttachmentsPerMessage) {
    throw new FeedbackAttachmentError('FEEDBACK_TOO_MANY_ATTACHMENTS', 'Too many attachments.');
  }

  void sweepAbandonedFeedbackAttachments().catch((error: unknown) => {
    logger.warn('Feedback', `Attachment cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  });

  const created = [];

  for (const file of files) {
    if (!policy.allowedAttachmentMimeTypes.includes(file.mimeType)) {
      throw new FeedbackAttachmentError('FEEDBACK_ATTACHMENT_TYPE', 'Attachment type is not allowed.');
    }
    if (file.buffer.byteLength > policy.maxAttachmentSizeBytes) {
      throw new FeedbackAttachmentError('FEEDBACK_ATTACHMENT_SIZE', 'Attachment is too large.');
    }

    const attachmentId = crypto.randomUUID();
    const safeName = sanitizeFileName(file.fileName);
    const storageKey = path.join('staged', stagedFolder(file.stagedSessionKey), `${attachmentId}-${safeName}`);
    const absolutePath = resolveStorageKey(storageKey);
    await ensureDir(path.dirname(absolutePath));
    await fs.writeFile(absolutePath, file.buffer);

    const row = await feedbackRepository.createAttachment({
      fileName: safeName,
      mimeType: file.mimeType,
      sizeBytes: file.buffer.byteLength,
      storageKey,
      uploadedByUserId: file.uploadedByUserId,
      stagedSessionKey: file.stagedSessionKey,
    });

    created.push({
      id: String(row.id),
      fileName: row.fileName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      createdAt: row.createdAt.toISOString(),
    });
  }

  return created;
};

export const linkAttachmentsToMessage = async (input: {
  attachmentIds: string[];
  feedbackId: bigint;
  messageId: bigint;
  stagedSessionKey?: string | null;
  uploaderUserId: number | null;
}) => {
  if (!input.attachmentIds.length) return;
  const ids = input.attachmentIds
    .map((value) => BigInt(value))
    .filter((value) => value > 0n);

  const attachments = await feedbackRepository.findUnlinkedAttachments(ids, input.stagedSessionKey);

  if (attachments.length !== ids.length) {
    throw new FeedbackAttachmentError('FEEDBACK_ATTACHMENT_INVALID', 'One or more attachments are invalid.');
  }

  for (const attachment of attachments) {
    // Ids can be guessed: the sender is the user who uploaded the file, or has the session it came from.
    const uploaderId = input.uploaderUserId == null ? null : BigInt(input.uploaderUserId);
    const isBothKnown = attachment.uploadedByUserId != null && uploaderId != null;
    const isAllowed = isBothKnown
      ? attachment.uploadedByUserId === uploaderId
      : Boolean(input.stagedSessionKey) && attachment.stagedSessionKey === input.stagedSessionKey;
    if (!isAllowed) {
      throw new FeedbackAttachmentError('FEEDBACK_ATTACHMENT_FORBIDDEN', 'Attachment access denied.');
    }
  }

  await feedbackRepository.linkAttachments(ids, input.feedbackId, input.messageId);
};

export const readAttachmentFile = async (storageKey: string): Promise<Buffer> => {
  return fs.readFile(resolveStorageKey(storageKey));
};

export const mapAttachmentRows = (
  rows: Array<{
    id: bigint;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: Date;
  }>,
) => rows.map((row) => ({
  id: String(row.id),
  fileName: row.fileName,
  mimeType: row.mimeType,
  sizeBytes: row.sizeBytes,
  createdAt: row.createdAt.toISOString(),
}));
