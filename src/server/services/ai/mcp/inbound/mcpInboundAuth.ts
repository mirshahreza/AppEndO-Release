import type { NextFunction, Request, Response } from 'express';
import { isHttpError } from '../../../../errors/HttpError';
import { openMcpClientByKey, type OpenMcpClient } from '../../mcpClients.service';

export const extractInboundMcpApiKey = (req: Request): string | undefined => {
  const apiKeyHeader = req.header('x-api-key')?.trim();
  if (apiKeyHeader) return apiKeyHeader;

  const authorization = req.header('authorization')?.trim() ?? '';
  if (authorization.toLowerCase().startsWith('bearer ')) {
    return authorization.slice(7).trim() || undefined;
  }

  return undefined;
};

/** The program of this request, set by `requireInboundMcpClient`. */
export const inboundMcpClientOf = (res: Response): OpenMcpClient => res.locals.mcpClient as OpenMcpClient;

/** #203 — every request is checked anew: the key, its user as they are now, and the admin's setting. */
export const requireInboundMcpClient = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.locals.mcpClient = await openMcpClientByKey(extractInboundMcpApiKey(req));
  } catch (error) {
    if (isHttpError(error)) {
      if (error.statusCode === 401) res.setHeader('WWW-Authenticate', 'Bearer');
      res.status(error.statusCode).json({ success: false, error: error.message });
      return;
    }
    console.error('[mcp-inbound] the key could not be checked:', error instanceof Error ? error.message : error);
    res.status(500).json({ success: false, error: 'Internal server error' });
    return;
  }
  next();
};
