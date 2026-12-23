import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { capabilityScopeForAudience } from '../../../../../shared/api/contracts/ai/assistantAudience';
import type { AiCapabilityPackId } from '../../../../../shared/api/contracts/ai/capabilityPacks';
import { resolveMcpClientPackIds } from '../../mcpAccess.service';
import type { OpenMcpClient } from '../../mcpClients.service';
import { createInboundMcpServer } from './createInboundMcpServer';
import { inboundMcpClientOf } from './mcpInboundAuth';

/** Sessions one program may have open in this process; a new one closes the oldest. */
export const INBOUND_MCP_MAX_SESSIONS_PER_CLIENT = 20;
const SESSION_IDLE_MS = 60 * 60_000;

type InboundMcpSession = {
  transport: StreamableHTTPServerTransport;
  server: McpServer;
  clientId: string;
  /** What the tools of this session were made for; when it changes, the program starts anew. */
  scope: string;
  lastUsedAt: number;
};

const sessions = new Map<string, InboundMcpSession>();

const closeSession = (sessionId: string): void => {
  const session = sessions.get(sessionId);
  if (!session) return;
  sessions.delete(sessionId);
  void session.server.close().catch((error: unknown) => {
    console.warn('[mcp-inbound] a session did not close:', error instanceof Error ? error.message : error);
  });
};

/** Closes what an ended key still has open here; another process refuses its next request. */
export const closeInboundMcpSessionsOf = (clientId: string): void => {
  for (const [sessionId, session] of [...sessions]) {
    if (session.clientId === clientId) closeSession(sessionId);
  }
};

const makeRoomFor = (clientId: string): void => {
  const idleSince = Date.now() - SESSION_IDLE_MS;
  for (const [sessionId, session] of [...sessions]) {
    if (session.lastUsedAt < idleSince) closeSession(sessionId);
  }
  const own = [...sessions].filter(([, session]) => session.clientId === clientId).sort(([, a], [, b]) => a.lastUsedAt - b.lastUsedAt);
  own.slice(0, Math.max(0, own.length - INBOUND_MCP_MAX_SESSIONS_PER_CLIENT + 1)).forEach(([sessionId]) => closeSession(sessionId));
};

const jsonRpcError = (res: Response, status: number, message: string) => {
  if (res.headersSent) return;
  res.status(status).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message,
    },
    id: null,
  });
};

const failed = (res: Response, error: unknown): void => {
  console.error('[mcp-inbound] request failed:', error instanceof Error ? error.message : error);
  jsonRpcError(res, 500, 'Internal server error');
};

const packIdsOf = async (client: OpenMcpClient): Promise<AiCapabilityPackId[]> => {
  const packIds = await resolveMcpClientPackIds({ userId: client.ownerUserId, email: client.principal.email });
  return capabilityScopeForAudience({ packIds, mcpServerIds: [] }, client.audience).packIds;
};

const scopeOf = (client: OpenMcpClient, packIds: readonly AiCapabilityPackId[]): string => (
  JSON.stringify([client.access, client.audience.audience, [...(client.principal.roles ?? [])].sort(), [...packIds].sort()])
);

/**
 * The session of this request, when it is this program's and its user still has the same access.
 * Anything else is 404, which tells the program to start a new session.
 */
const openSession = async (req: Request, res: Response): Promise<InboundMcpSession | null> => {
  const sessionId = req.header('mcp-session-id');
  if (!sessionId) {
    jsonRpcError(res, 400, 'Bad Request: No session ID provided');
    return null;
  }
  const client = inboundMcpClientOf(res);
  const session = sessions.get(sessionId);
  if (session?.clientId === client.id) {
    if (session.scope === scopeOf(client, await packIdsOf(client))) {
      session.lastUsedAt = Date.now();
      return session;
    }
    closeSession(sessionId);
  }
  jsonRpcError(res, 404, 'Session not found');
  return null;
};

export const handleInboundMcpPost = async (req: Request, res: Response): Promise<void> => {
  try {
    if (req.header('mcp-session-id') || !isInitializeRequest(req.body)) {
      const session = await openSession(req, res);
      await session?.transport.handleRequest(req, res, req.body);
      return;
    }

    const client = inboundMcpClientOf(res);
    const packIds = await packIdsOf(client);
    const server = createInboundMcpServer(client, packIds);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sessionId) => {
        makeRoomFor(client.id);
        sessions.set(sessionId, { transport, server, clientId: client.id, scope: scopeOf(client, packIds), lastUsedAt: Date.now() });
      },
    });

    transport.onclose = () => {
      if (transport.sessionId) sessions.delete(transport.sessionId);
    };

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    failed(res, error);
  }
};

export const handleInboundMcpGet = async (req: Request, res: Response): Promise<void> => {
  try {
    const session = await openSession(req, res);
    await session?.transport.handleRequest(req, res);
  } catch (error) {
    failed(res, error);
  }
};

export const handleInboundMcpDelete = async (req: Request, res: Response): Promise<void> => {
  try {
    const session = await openSession(req, res);
    if (!session) return;
    await session.transport.handleRequest(req, res);
    sessions.delete(session.transport.sessionId ?? '');
  } catch (error) {
    failed(res, error);
  }
};

export const resetInboundMcpSessionsForTests = (): void => {
  sessions.clear();
};

export const getInboundMcpSessionCountForTests = (): number => sessions.size;
