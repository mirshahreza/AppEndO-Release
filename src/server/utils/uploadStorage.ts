import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, RequestHandler } from 'express';
import multer from 'multer';

/**
 * #327 R8 — the one way to receive multipart files. Every size and count is limited, and what is refused
 * gets a JSON answer. Do not call `multer()` in a route.
 */

const MB = 1024 * 1024;
/** Boundaries, part headers and text fields around the files. */
const FORM_OVERHEAD_BYTES = 2 * MB;
const UPLOAD_FOLDER = path.join(os.tmpdir(), 'appendo-uploads');
const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;

type UploadOptions = {
  maxFileBytes: number;
  /** All files of one request together (default: `maxFileBytes`). */
  maxTotalBytes?: number;
  /** Text fields beside the files (default 10). */
  maxFields?: number;
  /**
   * - `memory` (default): for small files of signed-in users. The route reads `file.buffer`.
   * - `disk`: the route reads `file.path`; the file is deleted when the request ends.
   * - `disk-then-memory`: received on disk, so a slow sender holds no memory, then given as `file.buffer`.
   */
  storage?: 'memory' | 'disk' | 'disk-then-memory';
  /** A message refuses the file, `null` takes it. */
  refuse?: (file: Express.Multer.File) => string | null;
  /** `utf8` for clients that send the file name as it is. */
  defParamCharset?: string;
};

class RefusedFileError extends Error {}

let isFolderSwept = false;
/** Files a stopped server left behind are removed once per start. */
const prepareFolder = (): string => {
  fs.mkdirSync(UPLOAD_FOLDER, { recursive: true, mode: 0o700 });
  if (!isFolderSwept) {
    isFolderSwept = true;
    for (const name of fs.readdirSync(UPLOAD_FOLDER)) {
      const file = path.join(UPLOAD_FOLDER, name);
      try {
        if (Date.now() - fs.statSync(file).mtimeMs > ABANDONED_AFTER_MS) fs.rmSync(file, { force: true });
      } catch {
        // Another server process removed it first.
      }
    }
  }
  return UPLOAD_FOLDER;
};

const diskStorage = multer.diskStorage({
  destination: (_req, _file, done) => {
    try {
      done(null, prepareFolder());
    } catch (error) {
      done(error as Error, '');
    }
  },
  filename: (_req, _file, done) => { done(null, randomUUID()); },
});

const filesOf = (req: Request): Express.Multer.File[] => (
  Array.isArray(req.files) ? req.files : req.file ? [req.file] : []
);

const receive = (options: UploadOptions, maxFiles: number, middlewareOf: (upload: multer.Multer) => RequestHandler): RequestHandler => {
  const maxFields = options.maxFields ?? 10;
  const maxTotalBytes = options.maxTotalBytes ?? options.maxFileBytes;
  const storage = options.storage ?? 'memory';
  const parse = middlewareOf(multer({
    storage: storage === 'memory' ? multer.memoryStorage() : diskStorage,
    limits: {
      fileSize: options.maxFileBytes,
      files: maxFiles,
      fields: maxFields,
      parts: maxFiles + maxFields,
      fieldNameSize: 200,
      fieldSize: MB,
    },
    fileFilter: (_req, file, done) => {
      const refusal = options.refuse?.(file) ?? null;
      if (refusal) done(new RefusedFileError(refusal));
      else done(null, true);
    },
    ...(options.defParamCharset ? { defParamCharset: options.defParamCharset } : {}),
  }));

  return (req, res, next) => {
    const refuse = (status: number, error: string): void => { res.status(status).json({ success: false, error }); };
    const isForm = String(req.headers['content-type'] ?? '').toLowerCase().includes('multipart/form-data');
    if (isForm) {
      // Without a length the total is known only after the bytes arrived.
      const length = Number(req.headers['content-length'] ?? Number.NaN);
      if (!Number.isFinite(length)) {
        refuse(411, 'The upload must state its length.');
        return;
      }
      if (length > maxTotalBytes + FORM_OVERHEAD_BYTES) {
        refuse(413, 'The upload is too large.');
        return;
      }
    }

    const removeFiles = (): void => {
      for (const file of filesOf(req)) {
        if (file.path) fs.rm(file.path, { force: true }, () => undefined);
      }
    };
    if (storage !== 'memory') {
      res.once('finish', removeFiles);
      res.once('close', removeFiles);
    }

    parse(req, res, (error: unknown) => {
      void (async () => {
        if (error instanceof RefusedFileError) {
          refuse(400, error.message);
          return;
        }
        if (error instanceof multer.MulterError) {
          const isTooLarge = error.code === 'LIMIT_FILE_SIZE';
          refuse(isTooLarge ? 413 : 400, isTooLarge ? 'The file is too large.' : 'The upload could not be read.');
          return;
        }
        if (error) {
          refuse(400, 'The upload could not be read.');
          return;
        }
        if (filesOf(req).reduce((sum, file) => sum + file.size, 0) > maxTotalBytes) {
          refuse(413, 'The upload is too large.');
          return;
        }
        if (storage === 'disk-then-memory') {
          for (const file of filesOf(req)) file.buffer = await fs.promises.readFile(file.path);
          removeFiles();
        }
        next();
      })().catch(next);
    });
  };
};

/** One file in the form field `field`, given as `req.file`. */
export const uploadSingle = (field: string, options: UploadOptions): RequestHandler => (
  receive(options, 1, (upload) => upload.single(field))
);

/** Up to `maxFiles` files in the form field `field`, given as `req.files`. */
export const uploadArray = (field: string, maxFiles: number, options: UploadOptions): RequestHandler => (
  receive(options, maxFiles, (upload) => upload.array(field, maxFiles))
);
