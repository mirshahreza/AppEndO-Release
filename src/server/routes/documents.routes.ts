import { Router, type Express, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { DOCUMENT_CONTENT_MAX_CHARS, DOCUMENT_FORMATS, DOCUMENT_MAX_BYTES } from '../../shared/api/contracts/documents/types';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth } from '../middleware/auth.middleware';
import {
  addDocument,
  createDocument,
  deleteDocument,
  listDocuments,
  readDocument,
  readDocumentFile,
  searchDocuments,
  type DocumentReader,
} from '../services/documents/documents.service';
import { asyncHandler } from '../utils/asyncHandler';
import { toFunctionDocAccessPrincipal } from '../utils/functionDocAccess';

/**
 * #203 — documents of the signed-in user and of the organization (`/api/documents`). Who may read
 * one is decided in the service, the same for every route here.
 */

const readerOf = (req: Request): DocumentReader => {
  const { isAdmin, roles } = toFunctionDocAccessPrincipal(req);
  const userId = Number(req.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new HttpError(401, 'Missing authenticated actor.');
  return { userId, roles: roles ?? [], isAdmin };
};

const onError = {
  onError: (error: unknown, _req: Request, res: Response) => {
    if (!isHttpError(error)) return false;
    res.status(error.statusCode).json({ success: false, error: error.message });
    return true;
  },
};

// File names come as UTF-8 (Persian names).
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: DOCUMENT_MAX_BYTES, files: 1, fields: 3 }, defParamCharset: 'utf8' });
const receiveFile = (req: Request, res: Response, next: NextFunction): void => {
  upload.single('file')(req, res, (error: unknown) => {
    if (!error) return next();
    const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({ success: false, error: tooLarge ? 'The file is too large.' : 'The upload could not be read.' });
  });
};

const jsonList = z.string().transform((value, context) => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    context.addIssue({ code: 'custom', message: 'roles must be a JSON list.' });
    return z.NEVER;
  }
}).pipe(z.array(z.string().trim().min(1).max(100)).min(1).max(50));
const uploadSchema = z.object({
  title: z.string().trim().max(200).optional(),
  scope: z.enum(['personal', 'organization']).default('personal'),
  /** Left out: everyone signed in. */
  roles: jsonList.optional(),
}).strict();
const createSchema = z.object({
  format: z.enum(DOCUMENT_FORMATS),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(DOCUMENT_CONTENT_MAX_CHARS),
}).strict();
const partSchema = z.coerce.number().int().min(1).default(1);

const parse = <T,>(schema: z.ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid request.');
  return parsed.data;
};

export const mountDocumentsRoutes = (app: Express): void => {
  const documents = Router();
  documents.get('/', asyncHandler(async (req: Request, res: Response) => {
    const items = await listDocuments(readerOf(req));
    res.json({ success: true, items, totalCount: items.length });
  }, 'Failed to load the documents.', onError));

  documents.get('/search', asyncHandler(async (req: Request, res: Response) => {
    const items = await searchDocuments(String(req.query.query ?? '').slice(0, 500), readerOf(req));
    res.json({ success: true, items, totalCount: items.length });
  }, 'Failed to search the documents.', onError));

  documents.post('/', asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json({ success: true, item: await createDocument(parse(createSchema, req.body ?? {}), readerOf(req)) });
  }, 'Failed to create the document.', onError));

  documents.post('/upload', receiveFile, asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw new HttpError(400, 'Send one file in the "file" field.');
    const { title, scope, roles } = parse(uploadSchema, { ...req.body });
    const item = await addDocument({ fileName: req.file.originalname, title, scope, roles: roles ?? null, bytes: req.file.buffer }, readerOf(req));
    res.status(201).json({ success: true, item });
  }, 'Failed to save the document.', onError));

  documents.get('/:id', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, item: await readDocument(String(req.params.id), parse(partSchema, req.query.part), readerOf(req)) });
  }, 'Failed to read the document.', onError));

  documents.get('/:id/content', asyncHandler(async (req: Request, res: Response) => {
    const file = await readDocumentFile(String(req.params.id), readerOf(req));
    // Always a download: an uploaded file never opens as a page of this app.
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.send(file.bytes);
  }, 'Failed to read the file.', onError));

  documents.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
    await deleteDocument(String(req.params.id), readerOf(req));
    res.json({ success: true });
  }, 'Failed to delete the document.', onError));

  app.use('/api/documents', requireAuth, documents);
};
