import type { Request, Response } from 'express';
import { normalizeAuthRoles } from '../middleware/auth.middleware';
import { getSessionContextForUser } from '../services/attributes/sessionContext.service';
import type { EdgeDbQueryFn, ServerFunctionService } from '../services/server-function.service';
import { asyncHandler } from '../utils/asyncHandler';
import { sendHttpError } from '../utils/controllerHttp';

export class ServerFunctionController {
  constructor(
    private readonly edgeService: ServerFunctionService,
    private readonly edgeDbQuery: EdgeDbQueryFn,
  ) {}

  execute = asyncHandler(async (req: Request, res: Response) => {
    await this.edgeService.execute(req, res, {
      code: req.body?.code,
      timeoutMs: req.body?.timeoutMs,
      memoryLimit: req.body?.memoryLimit ?? req.body?.runRam,
      runtimeVersion: req.body?.runtimeVersion ?? req.body?.vmMode,
      language: req.body?.language,
      useGlobalConfig: req.body?.useGlobalConfig,
      enableLogs: req.body?.enableLogs,
      dbContext: req.body?.dbContext,
      edgeCache: req.body?.edgeCache,
      engineType: req.body?.engineType ?? req.body?.engine_type,
      metadataJson: req.body?.metadataJson ?? req.body?.metadata_json,
      functionId: req.body?.functionId ?? req.body?.function_id,
      actorUserId: req.auth?.userId,
      authRoles: normalizeAuthRoles(req),
      sessionContextLoader: (userId) => getSessionContextForUser(userId, req.auth?.role),
    }, this.edgeDbQuery);
  }, 'Request failed.', {
    onError: (error, _req, res) => {
      if (res.headersSent) {
        return true;
      }
      sendHttpError(res, error, 'Request failed.');
      return true;
    },
  });
}
