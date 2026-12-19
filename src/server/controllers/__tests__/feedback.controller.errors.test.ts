import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { FeedbackController, ticketIdParam } from '../feedback.controller';
import { FeedbackServiceError, type FeedbackService } from '../../services/feedback/feedback.service';
import type { FeedbackTextToolsService } from '../../services/feedback/feedbackTextTools.service';
import type { FeedbackTriageService } from '../../services/feedback/feedbackTriage.service';

const makeRes = () => {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  return { res: { json, status } as unknown as Response, json, status };
};

const makeController = (service: Partial<FeedbackService>) =>
  new FeedbackController(
    service as FeedbackService,
    {} as FeedbackTextToolsService,
    {} as FeedbackTriageService,
  );

describe('ticketIdParam', () => {
  it('accepts a positive whole number', () => {
    expect(ticketIdParam({ params: { id: '31' } } as unknown as Request)).toBe(31);
  });

  it.each(['abc', '0', '-1', '1.5', '', ' ', '1e3', '12345678901234567'])('rejects %j with a 400', (id) => {
    expect(() => ticketIdParam({ params: { id } } as unknown as Request)).toThrowError(
      expect.objectContaining({ status: 400, code: 'FEEDBACK_INVALID_ID' }),
    );
  });
});

describe('FeedbackController error responses', () => {
  it('answers 400 for a ticket id that is not a number, without reaching the service', async () => {
    const getTicketDetail = vi.fn();
    const controller = makeController({ getTicketDetail });
    const { res, status, json } = makeRes();
    const next = vi.fn();

    await controller.getAdmin({ params: { id: 'settings' }, auth: { userId: 1 } } as unknown as Request, res, next);

    expect(getTicketDetail).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ success: false, code: 'FEEDBACK_INVALID_ID' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('answers 403 when the Inbox list is not allowed, instead of a 500', async () => {
    const listAdmin = vi.fn(async () => {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Inbox not allowed.');
    });
    const controller = makeController({ listAdmin });
    const { res, status, json } = makeRes();
    const next = vi.fn();

    await controller.listAdmin({ query: { bucket: 'UNASSIGNED' }, auth: { userId: 7 } } as unknown as Request, res, next);

    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ success: false, code: 'FEEDBACK_FORBIDDEN' }));
    expect(next).not.toHaveBeenCalled();
  });
});
