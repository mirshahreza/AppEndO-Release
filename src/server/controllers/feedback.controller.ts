import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { FeedbackService, FeedbackServiceError } from '../services/feedback/feedback.service';
import { FeedbackTextToolsService } from '../services/feedback/feedbackTextTools.service';
import { FeedbackTriageService } from '../services/feedback/feedbackTriage.service';
import { readAttachmentFile } from '../services/feedback/feedbackAttachment.service';
import { feedbackRepository } from '../domain/feedback/feedbackRepository';
import type {
  AssignFeedbackRequest,
  FeedbackInboxBucket,
  FeedbackStatus,
  PlatformFeedbackConfig,
  PostFeedbackMessageRequest,
  PostFeedbackPageReplyRequest,
  SubmitFeedbackRequest,
  TranslateFeedbackRequest,
  UpdateFeedbackStatusRequest,
} from '../../shared/api/contracts/feedback/types';
import { FEEDBACK_STATUSES } from '../../shared/api/contracts/feedback/constants';

const getStagedSessionKey = (req: Request): string => {
  const header = req.header('x-feedback-session');
  if (header && header.trim()) return header.trim().slice(0, 120);
  return `ip:${req.ip ?? 'unknown'}`;
};

const handleServiceError = (error: unknown, res: Response): boolean => {
  if (error instanceof FeedbackServiceError) {
    res.status(error.status).json({ success: false, error: error.message, code: error.code });
    return true;
  }
  return false;
};

/** The ticket id in the URL. Anything but a positive whole number is a 400, not a crash deeper down. */
export const ticketIdParam = (req: Request): number => {
  const raw = String(req.params.id ?? '').trim();
  if (!/^[1-9]\d{0,15}$/.test(raw)) {
    throw new FeedbackServiceError('FEEDBACK_INVALID_ID', 400, 'Feedback id must be a positive whole number.');
  }
  return Number(raw);
};

export class FeedbackController {
  constructor(
    private readonly service: FeedbackService,
    private readonly textTools: FeedbackTextToolsService,
    private readonly triage: FeedbackTriageService,
  ) {}

  getBootPolicy = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, feedbackPolicy: await this.service.getBootPolicy() });
  });

  getSubjects = asyncHandler(async (_req: Request, res: Response) => {
    res.json({
      success: true,
      subjects: await this.service.listSubjects(),
    });
  });

  getAdminConfig = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, config: this.service.getConfig() });
  });

  putAdminConfig = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as PlatformFeedbackConfig;
    const saved = this.service.saveConfig(body, req.auth?.userId ?? null);
    res.json({ success: true, config: saved });
  });

  submit = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.service.submitFeedback(
        req.body as SubmitFeedbackRequest,
        req.auth,
        getStagedSessionKey(req),
        req.ip,
      );
      res.status(201).json({ success: true, ticket: result.ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  uploadAttachments = asyncHandler(async (req: Request, res: Response) => {
    try {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      const attachments = await this.service.stageAttachments(
        files.map((file) => ({
          fileName: file.originalname,
          mimeType: file.mimetype,
          buffer: file.buffer,
        })),
        req.auth,
        getStagedSessionKey(req),
      );
      res.status(201).json({ success: true, attachments });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  listMine = asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(Number(req.query.page ?? 1), 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize ?? req.query.limit ?? 20), 1), 100);
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const statusRaw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const status = statusRaw && FEEDBACK_STATUSES.includes(statusRaw as FeedbackStatus)
      ? statusRaw as FeedbackStatus
      : undefined;
    const result = await this.service.listMine(req.auth!, {
      page,
      pageSize,
      search,
      status,
      subjectId,
    });
    res.json({ success: true, ...result });
  });

  getMine = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.getTicketDetail(ticketIdParam(req), req.auth);
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  postMineMessage = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.postMessage(
        ticketIdParam(req),
        { ...(req.body as PostFeedbackMessageRequest), kind: 'SUBMITTER' },
        req.auth!,
        getStagedSessionKey(req),
      );
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  markMineRead = asyncHandler(async (req: Request, res: Response) => {
    try {
      await this.service.markRead(ticketIdParam(req), req.auth!);
      res.json({ success: true });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  getAccess = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, capabilities: this.service.getCapabilities(req.auth) });
  });

  listPageComments = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.service.listPageComments(req.auth!, {
        pageKey: typeof req.query.pageKey === 'string' && req.query.pageKey.trim()
          ? req.query.pageKey.trim()
          : undefined,
        surfaceKey: typeof req.query.surfaceKey === 'string' ? req.query.surfaceKey : undefined,
        limit: Number(req.query.limit ?? 30),
        offset: Number(req.query.offset ?? 0),
      });
      res.json({ success: true, ...result });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  getPageComment = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.getPageComment(ticketIdParam(req), req.auth!);
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  postPageReply = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.postPageReply(
        ticketIdParam(req),
        req.body as PostFeedbackPageReplyRequest,
        req.auth!,
        getStagedSessionKey(req),
      );
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  addPageVote = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.setPageVote(ticketIdParam(req), true, req.auth!);
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  removePageVote = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.setPageVote(ticketIdParam(req), false, req.auth!);
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  listAdmin = asyncHandler(async (req: Request, res: Response) => {
    const bucket = (req.query.bucket as FeedbackInboxBucket | undefined) ?? 'ALL';
    const statusRaw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const status = statusRaw && FEEDBACK_STATUSES.includes(statusRaw as FeedbackStatus)
      ? statusRaw as FeedbackStatus
      : undefined;
    try {
      const result = await this.service.listAdmin(req.auth!, {
        bucket,
        limit: Number(req.query.limit ?? 50),
        pageKey: typeof req.query.pageKey === 'string' ? req.query.pageKey : undefined,
        status,
        priority: typeof req.query.priority === 'string' ? req.query.priority.toUpperCase() as import('../../shared/api/contracts/feedback/types').FeedbackPriority : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({ success: true, ...result });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  getAdmin = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.getTicketDetail(ticketIdParam(req), req.auth);
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  getTextToolsStatus = asyncHandler(async (req: Request, res: Response) => {
    try {
      res.json({ success: true, status: this.textTools.getStatus(req.auth) });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  translate = asyncHandler(async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Partial<TranslateFeedbackRequest>;
      const translation = await this.textTools.translate(ticketIdParam(req), body.language, req.auth!);
      res.json({ success: true, translation });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  prepareWorkText = asyncHandler(async (req: Request, res: Response) => {
    try {
      const workText = await this.textTools.prepareWorkText(ticketIdParam(req), req.auth!);
      res.json({ success: true, workText });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  suggestTriage = asyncHandler(async (req: Request, res: Response) => {
    try {
      const triage = await this.triage.suggest(ticketIdParam(req), req.auth!);
      res.json({ success: true, triage });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  postAdminMessage = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.postMessage(
        ticketIdParam(req),
        req.body as PostFeedbackMessageRequest,
        req.auth!,
        getStagedSessionKey(req),
      );
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  claim = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.claimTicket(ticketIdParam(req), req.auth!);
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  assign = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.assignTicket(
        ticketIdParam(req),
        req.body as AssignFeedbackRequest,
        req.auth!,
      );
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  updateStatus = asyncHandler(async (req: Request, res: Response) => {
    try {
      const ticket = await this.service.updateStatus(
        ticketIdParam(req),
        req.body as UpdateFeedbackStatusRequest,
        req.auth!,
      );
      res.json({ success: true, ticket });
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
    }
  });

  downloadAttachment = asyncHandler(async (req: Request, res: Response) => {
    const attachment = await feedbackRepository.findAttachmentById(BigInt(req.params.id));
    if (!attachment) {
      res.status(404).json({ success: false, error: 'Attachment not found.' });
      return;
    }
    try {
      await this.service.getTicketDetail(Number(attachment.feedbackId), req.auth);
    } catch (error) {
      if (!handleServiceError(error, res)) throw error;
      return;
    }
    const buffer = await readAttachmentFile(attachment.storageKey);
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${attachment.fileName}"`);
    res.send(buffer);
  });
}
