import type { Request, Response } from 'express';
import {
  CHAT_FILE_MAX_BYTES,
  CHAT_FILE_TYPES,
  resolveChatFileMimeType,
} from '../../shared/api/contracts/ai/chatFiles';
import type { AgentMessageAttachment } from '../../shared/api/contracts/ai/agentMessageAttachments';
import { asyncHandler } from '../utils/asyncHandler';
import { uploadSingle } from '../utils/uploadStorage';
import { findStoredFileForUser, readStoredFileBytes, saveStoredFile } from '../services/files/fileStore.service';

/** #31 — a chat message's files go to the File Store first; the message then holds the reference. */

export const chatFileUploadMiddleware = uploadSingle('file', { maxFileBytes: CHAT_FILE_MAX_BYTES });

export const uploadChatFile = asyncHandler(async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'Send one file in the "file" field.' });
    return;
  }
  const mimeType = resolveChatFileMimeType(file.originalname, file.mimetype);
  const type = mimeType ? CHAT_FILE_TYPES[mimeType] : undefined;
  if (!mimeType || !type) {
    res.status(415).json({ error: 'This file type cannot be attached to a chat message.' });
    return;
  }
  if (file.size > type.maxBytes) {
    res.status(413).json({ error: `The file is too large; the limit for this type is ${Math.round(type.maxBytes / 1024 / 1024)} MB.` });
    return;
  }
  const stored = await saveStoredFile({
    ownerUserId: req.auth!.userId,
    purpose: 'chat',
    name: file.originalname,
    mimeType,
    bytes: file.buffer,
  });
  const attachment: AgentMessageAttachment = {
    fileId: stored.fileKey,
    name: stored.name,
    mimeType: stored.mimeType,
    kind: type.kind,
    size: stored.sizeBytes,
  };
  res.status(201).json({ attachment });
}, 'Failed to store the file.');

export const readChatFile = asyncHandler(async (req: Request, res: Response) => {
  const record = await findStoredFileForUser(String(req.params.fileId ?? ''), req.auth!.userId);
  if (!record) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const bytes = await readStoredFileBytes(record);
  const inline = record.mimeType.startsWith('image/') || record.mimeType.startsWith('audio/');
  res.setHeader('Content-Type', record.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(record.name)}`);
  res.send(bytes);
}, 'Failed to read the file.');
