import type { ErrorRequestHandler } from 'express';
import { logger } from '../../core/logging/Logger';
import { recordServerError } from '../diagnostics/clientDiagnosticsStore';
import { isHttpError } from '../errors/HttpError';
import { getAsyncHandlerFallbackMessage } from '../utils/asyncHandler';
import { sendHttpError, unexpectedErrorBody } from '../utils/controllerHttp';
import { redactSecretsInText } from '../utils/httpLogging';
import { requestLogPath } from '../utils/requestLogPath';

export const errorMiddleware: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const status = isHttpError(error) ? error.statusCode : 500;
  if (status >= 500) {
    const text = error instanceof Error ? (error.stack || error.message) : String(error);
    const redacted = redactSecretsInText(text);
    logger.error('HTTP', redacted, { requestId: _req.requestId });
    recordServerError({
      status,
      path: typeof _req.originalUrl === 'string' ? requestLogPath(_req.originalUrl).slice(0, 200) : '',
      message: redacted.slice(0, 500),
      at: new Date().toISOString(),
    });
  }

  const fallbackMessage = getAsyncHandlerFallbackMessage(error) || 'Internal server error.';
  if (isHttpError(error)) {
    sendHttpError(res, error, fallbackMessage);
    return;
  }
  res.status(500).json(unexpectedErrorBody(res, error, fallbackMessage));
};
