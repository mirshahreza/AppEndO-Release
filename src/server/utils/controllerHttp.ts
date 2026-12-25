import type { Response } from 'express';
import { logger } from '../../core/logging/Logger';
import { env } from '../config/env';
import { isHttpError } from '../errors/HttpError';

export const sendJsonBody = (res: Response, body: unknown): void => {
  if (res.headersSent) {
    return;
  }

  res.json(body);
};

/**
 * #327 L11 — what the client is told about an error nobody expected. In production the text of the error can
 * name tables, paths or hosts, so it stays in the log; `requestId` leads the operator to it.
 */
export const unexpectedErrorBody = (res: Response, error: unknown, fallbackMessage: string) => {
  const requestId = res.req?.requestId;
  const detail = error instanceof Error ? error.message : '';
  return {
    success: false as const,
    error: env.isProduction ? fallbackMessage : (detail || fallbackMessage),
    ...(requestId ? { requestId } : {}),
  };
};

/** Logs an unexpected error with the id its caller was given, then answers 500. */
export const sendUnexpectedError = (
  res: Response,
  error: unknown,
  fallbackMessage: string,
  extra: Record<string, unknown> = {},
): void => {
  logger.error('HTTP', fallbackMessage, {
    requestId: res.req?.requestId,
    error: error instanceof Error ? (error.stack || error.message) : String(error),
  });
  if (res.headersSent) return;
  res.status(500).json({ ...unexpectedErrorBody(res, error, fallbackMessage), ...extra });
};

export const sendHttpError = (res: Response, error: unknown, fallbackMessage: string) => {
  if (!isHttpError(error)) {
    sendUnexpectedError(res, error, fallbackMessage);
    return;
  }
  if (res.headersSent) {
    return;
  }
  res.status(error.statusCode).json({
    success: false,
    error: error.message,
    ...error.body,
  });
};
