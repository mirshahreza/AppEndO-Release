import type { Request, Response } from 'express';
import type { AiProviderKind } from '../../shared/api/contracts/ai/types';
import { AiValidationError } from '../../shared/api/contracts/ai/validators';
import { isHttpError, HttpError } from '../errors/HttpError';
import { AiService } from '../services/ai.service';
import { AgentService } from '../services/ai/agent.service';
import type { AiSettingsService } from '../services/ai/aiSettings.service';
import { ImageEditorAiService } from '../services/ai/imageEditorAi.service';
import { SqlConsoleAiService } from '../services/ai/sqlConsoleAi.service';
import { WorkflowDesignerAiService } from '../services/ai/workflowDesignerAi.service';
import { ServerFunctionAiService } from '../services/ai/serverFunctionAi.service';
import { ClientComponentAiService } from '../services/ai/clientComponentAi.service';
import { AiChatHistoryService } from '../services/ai/chatHistory.service';
import { AgentTraceService } from '../services/ai/agentTrace.service';
import { mcpAccessService } from '../services/ai/mcpAccess.service';
import { asyncHandler } from '../utils/asyncHandler';
import { logger } from '../../core/logging/Logger';
import { hasAdminRole } from '../middleware/auth.middleware';
import { toActorContext } from '../utils/requestContext';
import { toFunctionDocAccessPrincipal } from '../utils/functionDocAccess';
import { resolveRequestAssistantAudience } from '../utils/assistantAudience';
import { runWithRunAbortSignal } from '../../core/ai/agent/runAbort';
import { agentRegistry } from '../../core/ai/agents/agentRegistry';
import {
  listAgentRunEvents,
  readAgentRun,
  readAgentRunOwnedBy,
  startAgentRun,
  stopAgentRun,
  subscribeAgentRun,
  withChatAgent,
  type AgentRunStreamItem,
} from '../services/ai/agentRuns';
import { rememberUserCulture } from '../services/culture/userCulture.service';
import { resolveRunCultureContext } from '../../core/ai/agent/runCultureContext';
import { driveAgentRun } from '../services/ai/agentRunDriver';
import { AgentStoppedError, agentStoppedText, assertAgentMayWork } from '../services/ai/agentStopGate';
import { decideAgentRunApproval, InvalidApprovalArgumentsError } from '../services/ai/agentRunApprovals';
import { parseChatSessionListQuery } from '../../shared/api/contracts/ai/chatHistoryListQuery';
import { parseProposalOutcomeSummaryDays } from '../../shared/api/contracts/ai/proposalOutcomeTypes';
import { summarizeProposalOutcomes } from '../domain/endo-telemetry/proposalOutcomeRepository';
import { getLocalEmbeddingsModelStatus as readLocalEmbeddingsModelStatus } from '../../core/ai/providers/localEmbeddingsModelLifecycle';
import { getWorkspaceEmbeddingsIndexStatus as readWorkspaceEmbeddingsIndexStatus } from '../../core/ai/tools/native/workspaceEmbeddingsIndex';

export class AiController {
  constructor(
    private readonly aiService = new AiService(),
    private readonly aiSettingsService?: AiSettingsService,
    private readonly imageEditorAiService = new ImageEditorAiService(),
    private readonly sqlConsoleAiService?: SqlConsoleAiService,
    private readonly workflowDesignerAiService = new WorkflowDesignerAiService(),
    private readonly chatHistoryService = new AiChatHistoryService(),
    private readonly agentService = new AgentService(),
    private readonly agentTraceService = new AgentTraceService(),
    private readonly serverFunctionAiService = new ServerFunctionAiService(),
    private readonly clientComponentAiService = new ClientComponentAiService(),
  ) {}

  chat = asyncHandler(async (req: Request, res: Response) => {
    const { messages, modelId, pageContext, contextResources, contextEntity } = req.body || {};
    const result = await this.aiService.chat(messages, modelId, pageContext, contextResources, {
      contextEntity,
      auth: req.auth,
      audience: resolveRequestAssistantAudience(req),
    });
    res.json(result.body);
  }, 'Failed to process AI chat.', {
    onError: (error, _req, res) => {
      logger.error('AIAPI', 'Chat request failed', { error });
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Failed to process AI chat.';
      const status = /not configured|disabled|not found/i.test(message) ? 503 : 500;
      res.status(status).json({ error: message });
      return true;
    },
  });

  imageEdit = asyncHandler(async (req: Request, res: Response) => {
    const { prompt, imageDataUrl, modelId, history } = req.body || {};
    const result = await this.imageEditorAiService.edit({ prompt, imageDataUrl, modelId, history });
    res.json({ success: true, ...result.body });
  }, 'Failed to process AI image edit.', {
    onError: (error, _req, res) => {
      logger.error('AIAPI', 'Image edit request failed', { error });
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Failed to process AI image edit.';
      const status = /not configured|disabled|not found/i.test(message) ? 503 : 500;
      res.status(status).json({ success: false, error: message });
      return true;
    },
  });

  sqlConsoleAssist = asyncHandler(async (req: Request, res: Response) => {
    const { prompt, dataSourceId, sqlSnapshot, previousResultPreview, allowWrite, modelId, history } = req.body || {};
    if (!this.sqlConsoleAiService) {
      throw new HttpError(500, 'SQL Console AI assist is not configured.');
    }
    const result = await this.sqlConsoleAiService.assist({ prompt, dataSourceId, sqlSnapshot, previousResultPreview, allowWrite, modelId, history });
    res.json({ success: true, ...result.body });
  }, 'Failed to process SQL Console AI assist.', {
    onError: (error, _req, res) => {
      logger.error('AIAPI', 'SQL Console assist request failed', { error });
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Failed to process SQL Console AI assist.';
      const status = /not configured|disabled|not found/i.test(message) ? 503 : 500;
      res.status(status).json({ success: false, error: message });
      return true;
    },
  });

  workflowDesignerAssist = asyncHandler(async (req: Request, res: Response) => {
    const { prompt, workflowSnapshot, modelId, history } = req.body || {};
    const result = await this.workflowDesignerAiService.assist({ prompt, workflowSnapshot, modelId, history });
    res.json({ success: true, ...result.body });
  }, 'Failed to process Workflow Designer AI assist.', {
    onError: (error, _req, res) => {
      logger.error('AIAPI', 'Workflow Designer assist request failed', { error });
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Failed to process Workflow Designer AI assist.';
      const status = /not configured|disabled|not found/i.test(message) ? 503 : 500;
      res.status(status).json({ success: false, error: message });
      return true;
    },
  });

  serverFunctionAssist = asyncHandler(async (req: Request, res: Response) => {
    const { prompt, functionSnapshot, modelId, history } = req.body || {};
    const result = await this.serverFunctionAiService.assist({ prompt, functionSnapshot, modelId, history });
    res.json({ success: true, ...result.body });
  }, 'Failed to process Server Function AI assist.', {
    onError: (error, _req, res) => {
      logger.error('AIAPI', 'Server Function assist request failed', { error });
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Failed to process Server Function AI assist.';
      const status = /not configured|disabled|not found/i.test(message) ? 503 : 500;
      res.status(status).json({ success: false, error: message });
      return true;
    },
  });

  clientComponentAssist = asyncHandler(async (req: Request, res: Response) => {
    const { prompt, layoutSnapshot, modelId, history } = req.body || {};
    const result = await this.clientComponentAiService.assist({ prompt, layoutSnapshot, modelId, history });
    res.json({ success: true, ...result.body });
  }, 'Failed to process Client Component AI assist.', {
    onError: (error, _req, res) => {
      logger.error('AIAPI', 'Client Component assist request failed', { error });
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Failed to process Client Component AI assist.';
      const status = /not configured|disabled|not found/i.test(message) ? 503 : 500;
      res.status(status).json({ success: false, error: message });
      return true;
    },
  });

  chatStream = async (req: Request, res: Response) => {
    const { messages, modelId, pageContext, contextResources, contextEntity } = req.body || {};

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    // #31 — the browser closing the stream (Stop) aborts the model request.
    const disconnect = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) disconnect.abort();
    });

    try {
      await assertAgentMayWork({ userId: Number(req.auth?.userId) });
      const result = await runWithRunAbortSignal(disconnect.signal, () => this.aiService.chatStream(messages, modelId, (delta) => {
        writeEvent({ type: 'delta', text: delta });
      }, pageContext, contextResources, { contextEntity, auth: req.auth, audience: resolveRequestAssistantAudience(req) }));
      writeEvent({
        type: 'done',
        text: result.body.text,
        modelId: result.body.modelId,
        streamed: result.body.streamed,
      });
      res.end();
    } catch (error) {
      if (disconnect.signal.aborted) {
        logger.info('AIAPI', 'Chat stream stopped by the client');
        res.end();
        return;
      }
      logger.error('AIAPI', 'Chat stream failed', { error });
      const message = error instanceof HttpError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Failed to process AI chat stream.';
      const status = error instanceof HttpError
        ? error.statusCode
        : /not configured|disabled|not found/i.test(message)
          ? 503
          : 500;
      if (!res.headersSent) {
        res.status(status).json({ error: message });
        return;
      }
      writeEvent({ type: 'error', error: message });
      res.end();
    }
  };

  agentRun = async (req: Request, res: Response) => {
    const writeItem = (item: AgentRunStreamItem) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`data: ${JSON.stringify(item.seq === undefined ? item.event : { ...item.event, seq: item.seq })}\n\n`);
    };

    // #31 — the run is a DB record and does not end when the browser goes away: the chat
    // reattaches with GET /api/ai/agent/runs/:runId/stream. Stop is POST /api/ai/agent/stop.
    const actor = toActorContext(req, hasAdminRole(req));
    const requestedSessionId = Number(req.body?.sessionId);
    const chatSessionId = Number.isInteger(requestedSessionId) && requestedSessionId > 0 ? requestedSessionId : undefined;
    // A run goes only into the caller's own chat; another user's chat is not found.
    if (chatSessionId) {
      let owned: boolean;
      try {
        owned = await this.chatHistoryService.isSessionOwnedBy(chatSessionId, actor.userId);
      } catch (error) {
        logger.error('AIAPI', 'Agent run could not check its chat', { error });
        res.status(500).json({ error: 'Failed to start the agent run.' });
        return;
      }
      if (!owned) {
        res.status(404).json({ error: 'Chat session was not found.' });
        return;
      }
    }
    void rememberUserCulture(Number(actor.userId), req.body?.cultureId);
    let run: Awaited<ReturnType<typeof startAgentRun>>;
    // #31 decision 26 — from the portal the chat comes from, never from a flag in the body.
    let audience = resolveRequestAssistantAudience(req);
    try {
      audience = await withChatAgent(audience, chatSessionId);
      run = await startAgentRun({
        userId: actor.userId,
        trigger: 'chat',
        agent: agentRegistry.forAudience(audience),
        ...(chatSessionId ? { chatSessionId } : {}),
      });
    } catch (error) {
      if (error instanceof AgentStoppedError) {
        const cultureId = typeof req.body?.cultureId === 'string' ? req.body.cultureId : undefined;
        res.status(error.statusCode).json({
          error: await agentStoppedText(resolveRunCultureContext(cultureId ? { cultureId } : undefined).language),
          code: error.code,
        });
        return;
      }
      logger.error('AIAPI', 'Agent run could not start', { error });
      res.status(500).json({ error: 'Failed to start the agent run.' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    writeItem({ event: { type: 'run_started', runId: run.runId } });
    const unsubscribe = subscribeAgentRun(run.runId, writeItem);
    res.on('close', () => unsubscribe?.());

    try {
      // #31 — a run that stops for the user's approval saves itself as waiting_approval; the chat
      // follows it on GET /api/ai/agent/runs/:runId/stream until it goes on and ends.
      await driveAgentRun(run, {
        body: req.body || {},
        userId: actor.userId,
        ...(chatSessionId ? { chatSessionId } : {}),
        docAccessPrincipal: toFunctionDocAccessPrincipal(req),
        auth: req.auth,
        audience,
      });
    } finally {
      unsubscribe?.();
      if (!res.writableEnded) res.end();
    }
  };

  /**
   * #31 — reattach to a run: the stored events after `after` (a `seq` the chat already has),
   * then the live ones until the run ends. A run running in another process is followed by
   * reading the stored events every second.
   */
  agentRunStream = async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const runId = String(req.params.runId ?? '').trim();
    const afterSeq = Math.max(0, Number(req.query.after) || 0);
    // Only the user who started the run can follow it; another user's run is not found.
    const run = runId ? await readAgentRunOwnedBy(runId, actor.userId).catch(() => null) : null;
    if (!run) {
      res.status(404).json({ error: 'Run not found.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let lastSeq = afterSeq;
    let finished = false;
    let stopWatchingLive: () => void = () => undefined;
    const write = (item: AgentRunStreamItem) => {
      if (finished || res.writableEnded || res.destroyed) return;
      if (item.seq !== undefined) {
        if (item.seq <= lastSeq) return;
        lastSeq = item.seq;
      }
      res.write(`data: ${JSON.stringify(item.seq === undefined ? item.event : { ...item.event, seq: item.seq })}\n\n`);
      if (item.event.type === 'run_ended') {
        finished = true;
        res.end();
        stopWatchingLive();
      }
      // #31 — the run waits for approval: no process holds it now, so follow its stored events.
      if (item.event.type === 'run_status' && item.event.status === 'waiting_approval') stopWatchingLive();
    };
    res.on('close', () => {
      finished = true;
      stopWatchingLive();
    });

    /**
     * Follows the run live while it runs in this process, after the stored events it missed.
     * Live events are held until the stored ones are written, so none falls between the two.
     */
    const followLive = async (): Promise<void> => {
      let held: AgentRunStreamItem[] | null = [];
      let liveEnded: () => void = () => undefined;
      const liveDone = new Promise<void>((resolve) => {
        liveEnded = resolve;
      });
      let unsubscribe = subscribeAgentRun(runId, (item) => {
        if (held) held.push(item);
        else write(item);
      });
      stopWatchingLive = () => {
        unsubscribe?.();
        unsubscribe = null;
        liveEnded();
      };
      for (const item of await listAgentRunEvents(runId, lastSeq)) write(item);
      const pending = held;
      held = null;
      for (const item of pending) write(item);
      if (unsubscribe && !finished) await liveDone;
      stopWatchingLive();
    };

    try {
      await followLive();
      // Not running in this process, or waiting for approval: follow the stored events until the
      // run ends, and live again once it goes on here. A comment line keeps an idle connection open.
      let quietSince = Date.now();
      while (!finished) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        if (finished) return;
        const seqBefore = lastSeq;
        // eslint-disable-next-line no-await-in-loop
        const current = await readAgentRun(runId);
        if (current?.status === 'running') {
          // eslint-disable-next-line no-await-in-loop
          await followLive();
        } else {
          // eslint-disable-next-line no-await-in-loop
          for (const item of await listAgentRunEvents(runId, lastSeq)) write(item);
          if (!finished && current?.status !== 'waiting_approval') {
            write({ event: { type: 'run_ended', status: current?.status ?? 'interrupted' } });
          }
        }
        if (lastSeq !== seqBefore) quietSince = Date.now();
        else if (!finished && Date.now() - quietSince >= 15_000) {
          res.write(': waiting\n\n');
          quietSince = Date.now();
        }
      }
    } catch (error) {
      logger.error('AIAPI', 'Following an agent run failed', { runId, error });
      write({ event: { type: 'error', error: 'Could not follow the run.' } });
      if (!res.writableEnded) res.end();
    }
  };

  /** #31 — stops a run in progress; only the user who started it can. */
  agentStop = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const runId = typeof req.body?.runId === 'string' ? req.body.runId.trim() : '';
    if (!runId) {
      throw new HttpError(400, 'runId is required.');
    }
    const outcome = await stopAgentRun(runId, actor.userId);
    if (outcome === 'not_found') {
      throw new HttpError(404, 'Run not found.');
    }
    // A run that already ended is not an error: the user's intent (no run) already holds.
    res.json({ success: true, runId, stopped: outcome === 'stopped' });
  }, 'Failed to stop the agent run.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  getAgentTraces = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = Number(req.params.sessionId || 0);
    const result = await this.agentTraceService.listSessionTraces(
      toActorContext(req, hasAdminRole(req)),
      sessionId,
    );
    res.json(result.body);
  }, 'Failed to load agent traces.');

  agentApprovalDecision = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const input = (req.body ?? {}) as { approvalId?: unknown; decision?: unknown; arguments?: unknown };
    const approvalId = typeof input.approvalId === 'string' ? input.approvalId.trim() : '';
    const decision = input.decision === 'approved' || input.decision === 'denied' ? input.decision : null;
    if (!approvalId || !decision) {
      throw new HttpError(400, 'approvalId and decision ("approved" or "denied") are required.');
    }
    // #31 — the run waits on its record; only its own user finds it (another user's is "not found").
    // Decision 18 — an approved API call may carry the arguments the user edited on its form.
    let outcome: Awaited<ReturnType<typeof decideAgentRunApproval>>;
    try {
      outcome = await decideAgentRunApproval(approvalId, actor.userId, decision, input.arguments);
    } catch (error) {
      if (error instanceof InvalidApprovalArgumentsError) throw new HttpError(400, error.message);
      throw error;
    }
    if (outcome === 'not_found') {
      throw new HttpError(404, 'This approval request was already decided, or its run is no longer waiting.');
    }
    res.json({ success: true, approvalId, decision });
  }, 'Failed to record the approval decision.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  agentApply = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const result = await this.agentService.apply(req.body || {}, actor.userId);
    res.json(result.body);
  }, 'Failed to apply agent proposal.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  agentRollback = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const result = await this.agentService.rollback(req.body || {}, actor.userId);
    res.json(result.body);
  }, 'Failed to rollback agent apply.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  agentProposalFeedback = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const result = await this.agentService.recordProposalFeedback(req.body || {}, actor.userId);
    res.json(result.body);
  }, 'Failed to record proposal feedback.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  agentChatLatency = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.agentService.recordChatPerceivedLatency(req.body || {});
    res.json(result.body);
  }, 'Failed to record chat perceived latency.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  agentPlanApproval = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const result = await this.agentService.approveSemanticPlan(req.body || {}, actor.userId);
    res.json(result.body);
  }, 'Failed to approve semantic plan.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  agentPlanRepairExecute = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const result = await this.agentService.executeRepairRevision(req.body || {}, actor.userId);
    res.json(result.body);
  }, 'Failed to execute repair revision.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  getLatestAgentApply = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const rawSessionId = req.query.sessionId;
    const sessionId = rawSessionId !== undefined && rawSessionId !== ''
      ? Number(rawSessionId)
      : undefined;

    if (sessionId !== undefined && (!Number.isInteger(sessionId) || sessionId < 1)) {
      throw new HttpError(400, 'sessionId must be a positive integer.');
    }

    const result = await this.agentService.getLatestApplyId(sessionId, actor.userId);
    res.json(result.body);
  }, 'Failed to load latest agent apply.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ error: error.message });
        return true;
      }
      return false;
    },
  });

  getSettings = asyncHandler(async (_req: Request, res: Response) => {
    const result = this.requireSettingsService().getSettings();
    res.json(result.body);
  }, 'Failed to load AI settings.');

  replaceSettings = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().replaceSettings(req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to save AI settings.');

  updateGlobalSettings = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateGlobalSettings(req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to save AI settings.');

  listModels = asyncHandler(async (_req: Request, res: Response) => {
    const result = this.requireSettingsService().listModels();
    res.json(result.body);
  }, 'Failed to load AI models.');

  getLocalEmbeddingsModelStatus = asyncHandler(async (_req: Request, res: Response) => {
    res.json({
      success: true,
      status: readLocalEmbeddingsModelStatus(),
    });
  }, 'Failed to load local embeddings model status.');

  getWorkspaceEmbeddingsIndexStatus = asyncHandler(async (_req: Request, res: Response) => {
    res.json({
      success: true,
      status: readWorkspaceEmbeddingsIndexStatus(),
    });
  }, 'Failed to load workspace embeddings index status.');

  listAvailableModels = asyncHandler(async (_req: Request, res: Response) => {
    const result = this.requireSettingsService().listAvailableModels();
    res.json(result.body);
  }, 'Failed to load available AI models.');

  addModel = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().addModel(req.body || {});
      res.status(result.statusCode || 201).json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to create AI model.');

  updateModel = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateModel(String(req.params.id || ''), req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to update AI model.');

  deleteModel = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().deleteModel(String(req.params.id || ''));
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to delete AI model.');

  deleteProvider = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().deleteProvider(
        String(req.params.provider || '') as AiProviderKind,
      );
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to delete AI provider.');

  addProvider = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().addProvider(
        String(req.params.provider || '') as AiProviderKind,
        req.body || {},
      );
      res.status(result.statusCode ?? 201).json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to add AI provider.');

  updateProvider = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateProvider(
        String(req.params.provider || '') as AiProviderKind,
        req.body || {},
      );
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to update AI provider.');

  testProvider = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().testProvider(
        String(req.params.provider || '') as AiProviderKind,
      );
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : 'Connection test failed.';
      res.status(502).json({ success: false, error: message });
      return;
    }
  }, 'Failed to test AI provider connection.');

  testModel = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().testModel(String(req.params.id || ''));
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : 'Connection test failed.';
      res.status(502).json({ success: false, error: message });
      return;
    }
  }, 'Failed to test AI model connection.');

  listProviderRemoteModels = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().listProviderRemoteModels(
        String(req.params.provider || '') as AiProviderKind,
      );
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : 'Failed to list remote models.';
      res.status(502).json({ success: false, error: message });
      return;
    }
  }, 'Failed to list AI provider remote models.');

  listMcpServers = asyncHandler(async (_req: Request, res: Response) => {
    const result = this.requireSettingsService().listMcpServers();
    res.json(result.body);
  }, 'Failed to load MCP servers.');

  addMcpServer = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().addMcpServer(req.body || {});
      res.status(result.statusCode || 201).json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to create MCP server.');

  updateMcpServer = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateMcpServer(
        String(req.params.id || ''),
        req.body || {},
      );
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to update MCP server.');

  deleteMcpServer = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().deleteMcpServer(String(req.params.id || ''));
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to delete MCP server.');

  reviewMcpServer = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().reviewMcpServer(String(req.params.id || ''), req.body || {});
      res.json(result.body);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'MCP server review failed.';
      res.status(error instanceof AiValidationError ? 400 : 502).json({ success: false, error: message });
    }
  }, 'Failed to review MCP server.');

  testMcpServer = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().testMcpServer(String(req.params.id || ''));
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : 'Connection test failed.';
      res.status(502).json({ success: false, error: message });
      return;
    }
  }, 'Failed to test MCP server connection.');

  getMcpAccessMe = asyncHandler(async (req: Request, res: Response) => {
    const actor = toActorContext(req, hasAdminRole(req));
    const result = await mcpAccessService.getMe(actor.userId, actor.role);
    res.json(result.body);
  }, 'Failed to load MCP access.');

  getMcpAccessCatalog = asyncHandler(async (_req: Request, res: Response) => {
    const result = await mcpAccessService.getCatalog();
    res.json(result.body);
  }, 'Failed to load MCP access catalog.');

  getRoleMcpAccess = asyncHandler(async (req: Request, res: Response) => {
    const roleName = typeof req.params.roleName === 'string' ? req.params.roleName : '';
    const result = await mcpAccessService.getRoleGrants(roleName);
    res.json(result.body);
  }, 'Failed to load role MCP grants.');

  replaceRoleMcpAccess = asyncHandler(async (req: Request, res: Response) => {
    const roleName = typeof req.params.roleName === 'string' ? req.params.roleName : '';
    const actor = toActorContext(req, hasAdminRole(req));
    const result = await mcpAccessService.replaceRoleGrants(
      roleName,
      req.body || {},
      actor.userId || null,
    );
    res.json(result.body);
  }, 'Failed to update role MCP grants.');

  replaceMcpResourceAccessControl = asyncHandler(async (req: Request, res: Response) => {
    const resourceId = typeof req.params.resourceId === 'string' ? req.params.resourceId : '';
    try {
      const result = await this.requireSettingsService().replaceMcpResourceAccessControl(
        resourceId,
        req.body || {},
      );
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to update MCP resource access control.');

  updateWebSearchSettings = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateWebSearchSettings(req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to save web search settings.');

  updateAgentSettings = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateAgentSettings(req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to save agent settings.');

  updateHttpSettings = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateHttpSettings(req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to save HTTP settings.');

  updateInboundHostSettings = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateInboundHostSettings(req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to save inbound MCP host settings.');

  updateDefaultCapabilityPacks = asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = await this.requireSettingsService().updateDefaultCapabilityPacks(req.body || {});
      res.json(result.body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }, 'Failed to save default capability packs.');

  listChatSessions = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.chatHistoryService.listSessions(toActorContext(req, hasAdminRole(req)));
    res.setHeader('Cache-Control', 'private, max-age=15');
    res.json(result.body);
  }, 'Failed to load chat history.');

  getChatSession = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = Number(req.params.id || 0);
    if (!sessionId) {
      res.status(400).json({ success: false, error: 'Invalid chat session id.' });
      return;
    }

    const result = await this.chatHistoryService.getSession(toActorContext(req, hasAdminRole(req)), sessionId);
    res.json(result.body);
  }, 'Failed to load chat session.');

  createChatSession = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.chatHistoryService.createSession(
      toActorContext(req, hasAdminRole(req)),
      req.body || {},
    );
    res.status(result.statusCode || 201).json(result.body);
  }, 'Failed to create chat session.');

  updateChatSession = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = Number(req.params.id || 0);
    if (!sessionId) {
      res.status(400).json({ success: false, error: 'Invalid chat session id.' });
      return;
    }

    const result = await this.chatHistoryService.updateSession(
      toActorContext(req, hasAdminRole(req)),
      sessionId,
      req.body || {},
    );
    res.json(result.body);
  }, 'Failed to update chat session.');


  getProposalOutcomeSummary = asyncHandler(async (req: Request, res: Response) => {
    const days = parseProposalOutcomeSummaryDays(req.query.days);
    const summary = await summarizeProposalOutcomes(days);
    res.setHeader('Cache-Control', 'private, max-age=20');
    res.json({ success: true, ...summary });
  }, 'Failed to load proposal outcome summary.');

  listAllChatSessions = asyncHandler(async (req: Request, res: Response) => {
    const query = parseChatSessionListQuery(req.query as Record<string, unknown>);
    const result = await this.chatHistoryService.listAllSessions(
      toActorContext(req, hasAdminRole(req)),
      query,
    );
    res.setHeader('Cache-Control', 'private, max-age=20');
    res.json(result.body);
  }, 'Failed to load admin chat history.');

  getAdminChatSession = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = Number(req.params.id || 0);
    if (!sessionId) {
      res.status(400).json({ success: false, error: 'Invalid chat session id.' });
      return;
    }

    const result = await this.chatHistoryService.getSessionAdmin(
      toActorContext(req, hasAdminRole(req)),
      sessionId,
    );
    res.json(result.body);
  }, 'Failed to load admin chat session.');

  deleteAdminChatSession = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = Number(req.params.id || 0);
    if (!sessionId) {
      res.status(400).json({ success: false, error: 'Invalid chat session id.' });
      return;
    }

    const result = await this.chatHistoryService.deleteSessionAdmin(
      toActorContext(req, hasAdminRole(req)),
      sessionId,
    );
    res.json(result.body);
  }, 'Failed to delete admin chat session.');

  private requireSettingsService(): AiSettingsService {
    if (!this.aiSettingsService) {
      throw new Error('AI settings service is not configured.');
    }
    return this.aiSettingsService;
  }
}
