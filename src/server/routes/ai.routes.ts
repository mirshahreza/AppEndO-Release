import type { NextFunction, Request, Response } from 'express';
import { Router, type Express } from 'express';
import { AiController } from '../controllers/ai.controller';
import { chatFileUploadMiddleware, readChatFile, uploadChatFile } from '../controllers/aiChatFiles.controller';
import { requireAdminOrDeveloper, requireAuth, requireRole } from '../middleware/auth.middleware';
import { AiSettingsService } from '../services/ai/aiSettings.service';
import { DataSourcesService } from '../services/data-sources.service';
import type { EdgeDbQueryFn } from '../services/server-function.service';
import { requireBuilderArea } from '../services/settings/builderAreaGate';
import { SqlConsoleAiService } from '../services/ai/sqlConsoleAi.service';

type AiRoutesDeps = {
  settingsPath: string;
  aiChatRateLimiter: (req: Request, res: Response, next: NextFunction) => void;
  edgeDbQuery?: EdgeDbQueryFn;
};

/**
 * `/api/ai` in three groups, mounted narrowest audience first so none shadows another:
 *
 * - **User** (every signed-in user): chat, agent runs and their stream, stop and approvals, chat
 *   files, the caller's own chats, the caller's assistant access and the chat model list. Every
 *   route acts on the caller's own run, chat, file and approval only; another user's id answers 404,
 *   admins included (they read other users' chats on `/admin/chat-sessions`).
 * - **Developer** (ADMIN or DEVELOPER): code proposals (apply, rollback, plan approval, repair,
 *   latest apply, dismiss feedback), agent traces, the Studio editors' assists and image edit.
 * - **Admin**: AI settings, providers, models, MCP servers and access, and `/admin/*`.
 *
 * Routes in other files (`my-memory`, `my-usage`, `budgets`, `cost`, chat delete and export) are
 * mounted before this one.
 */
export const mountAiRoutes = (app: Express, deps: AiRoutesDeps): void => {
  const settingsService = new AiSettingsService({ settingsPath: deps.settingsPath });
  const dataSourcesService = new DataSourcesService({ settingsPath: deps.settingsPath, edgeDbQuery: deps.edgeDbQuery });
  const sqlConsoleAiService = new SqlConsoleAiService(dataSourcesService);
  const controller = new AiController(undefined, settingsService, undefined, sqlConsoleAiService);
  const adminOnly = requireRole('ADMIN');

  const userRouter = Router();
  userRouter.get('/models/available', controller.listAvailableModels);
  userRouter.get('/mcp-access/me', controller.getMcpAccessMe);
  userRouter.post('/chat', deps.aiChatRateLimiter, controller.chat);
  userRouter.post('/chat/stream', deps.aiChatRateLimiter, controller.chatStream);
  // #31 — a chat message's files: stored once in the File Store, sent by reference.
  userRouter.post('/files', deps.aiChatRateLimiter, chatFileUploadMiddleware, uploadChatFile);
  userRouter.get('/files/:fileId', readChatFile);
  userRouter.post('/agent/run', deps.aiChatRateLimiter, controller.agentRun);
  userRouter.post('/agent/stop', controller.agentStop);
  userRouter.get('/agent/runs/:runId/stream', controller.agentRunStream);
  userRouter.post('/agent/approval', deps.aiChatRateLimiter, controller.agentApprovalDecision);
  userRouter.post('/agent/chat-latency', deps.aiChatRateLimiter, controller.agentChatLatency);
  userRouter.get('/chats', controller.listChatSessions);
  userRouter.post('/chats', controller.createChatSession);
  userRouter.get('/chats/:id', controller.getChatSession);
  userRouter.put('/chats/:id', controller.updateChatSession);

  const developerRouter = Router();
  developerRouter.post('/agent/apply', deps.aiChatRateLimiter, controller.agentApply);
  developerRouter.post('/agent/rollback', deps.aiChatRateLimiter, controller.agentRollback);
  developerRouter.post('/agent/proposal-feedback', deps.aiChatRateLimiter, controller.agentProposalFeedback);
  developerRouter.post('/agent/plan-approval', deps.aiChatRateLimiter, controller.agentPlanApproval);
  developerRouter.post('/agent/plan-repair-execute', deps.aiChatRateLimiter, controller.agentPlanRepairExecute);
  developerRouter.get('/agent/latest-apply', deps.aiChatRateLimiter, controller.getLatestAgentApply);
  developerRouter.get('/agent/traces/:sessionId', controller.getAgentTraces);
  developerRouter.post('/image/edit', deps.aiChatRateLimiter, controller.imageEdit);
  developerRouter.post('/sql-console/assist', deps.aiChatRateLimiter, controller.sqlConsoleAssist);
  developerRouter.post('/workflow-designer/assist', deps.aiChatRateLimiter, controller.workflowDesignerAssist);
  developerRouter.post('/server-functions/assist', requireBuilderArea('serverFunctions'), deps.aiChatRateLimiter, controller.serverFunctionAssist);
  developerRouter.post('/client-components/assist', requireBuilderArea('clientComponents'), deps.aiChatRateLimiter, controller.clientComponentAssist);

  const adminRouter = Router();
  adminRouter.get('/settings', controller.getSettings);
  adminRouter.put('/settings', controller.updateGlobalSettings);
  adminRouter.get('/local-embeddings/status', controller.getLocalEmbeddingsModelStatus);
  adminRouter.get('/workspace-embeddings/status', controller.getWorkspaceEmbeddingsIndexStatus);
  adminRouter.get('/models', controller.listModels);
  adminRouter.post('/providers/:provider', controller.addProvider);
  adminRouter.put('/providers/:provider', controller.updateProvider);
  adminRouter.delete('/providers/:provider', controller.deleteProvider);
  adminRouter.post('/providers/:provider/test', controller.testProvider);
  adminRouter.get('/providers/:provider/remote-models', controller.listProviderRemoteModels);
  adminRouter.post('/models', controller.addModel);
  adminRouter.put('/models/:id', controller.updateModel);
  adminRouter.delete('/models/:id', controller.deleteModel);
  adminRouter.post('/models/:id/test', controller.testModel);
  adminRouter.get('/mcp-servers', controller.listMcpServers);
  adminRouter.get('/mcp-access/catalog', controller.getMcpAccessCatalog);
  adminRouter.get('/mcp-access/roles/:roleName', controller.getRoleMcpAccess);
  adminRouter.put('/mcp-access/roles/:roleName', controller.replaceRoleMcpAccess);
  adminRouter.put('/mcp-access/resources/:resourceId/access-control', controller.replaceMcpResourceAccessControl);
  adminRouter.post('/mcp-servers', controller.addMcpServer);
  adminRouter.put('/mcp-servers/:id', controller.updateMcpServer);
  adminRouter.delete('/mcp-servers/:id', controller.deleteMcpServer);
  adminRouter.post('/mcp-servers/:id/test', controller.testMcpServer);
  adminRouter.post('/mcp-servers/:id/review', controller.reviewMcpServer);
  adminRouter.put('/web-search', controller.updateWebSearchSettings);
  adminRouter.put('/agent-settings', controller.updateAgentSettings);
  adminRouter.put('/http', controller.updateHttpSettings);
  adminRouter.put('/inbound-mcp', controller.updateInboundHostSettings);
  adminRouter.put('/default-capability-packs', controller.updateDefaultCapabilityPacks);
  adminRouter.get('/admin/proposal-outcomes/summary', controller.getProposalOutcomeSummary);
  adminRouter.get('/admin/chat-sessions', controller.listAllChatSessions);
  adminRouter.get('/admin/chat-sessions/:id', controller.getAdminChatSession);
  adminRouter.delete('/admin/chat-sessions/:id', controller.deleteAdminChatSession);

  // Each guard runs only for a request the routers before it did not answer: a regular user on a
  // developer or admin route gets 403 from the developer guard, a developer on an admin route from
  // the admin guard.
  app.use('/api/ai', requireAuth, userRouter);
  app.use('/api/ai', requireAdminOrDeveloper, developerRouter);
  app.use('/api/ai', adminOnly, adminRouter);
};

export type { AiSettingsService };
