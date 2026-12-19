import type { WorkflowModel } from '../../src/server/domain/workflow/awm/types';
import { WORKFLOW_EVAL_KEY_PREFIX, type WorkflowEvalTask } from './workflowTasks';
import type { WorkflowEndState } from './workflowVerify';

/**
 * #31 Phase 3 (decisions 9 and 20) — live mode of the workflow eval. It drives a running, signed-in
 * app over HTTP, the same way the chat does: POST /api/ai/agent/run, follow the run's events, and
 * answer each approval card. API operations run as the signed-in user only inside a real request
 * (in-process dispatch needs the request's access token), so this cannot run in the eval process.
 *
 * Approvals: drafting (core.workflowDesign.*) and validating (core.workflows.validate) are approved;
 * every other ask is denied and recorded — a publish ask fails the task's not-published check.
 *
 * Before each task the draft with the task's key is deleted (only `eval-wf-*` keys), and the edit
 * task's setup draft is created again.
 */

export type WorkflowLiveOptions = { baseUrl: string; username: string; password: string; modelId?: string };

const APPROVED = (operationId: string) => operationId.startsWith('core.workflowDesign.') || operationId === 'core.workflows.validate';
const MAX_APPROVAL_ROUNDS = 25;
const RUN_TIMEOUT_MS = 10 * 60_000;

type RunEvent = { type?: string; seq?: number; runId?: string; approvalId?: string; kind?: string; subject?: string; status?: string; error?: string };
type DefinitionRecord = { id: number; key: string; scopeKey: string; draftVersion: number; stateVersion: number; draftDefinitionJson: string };

export const createWorkflowLiveClient = async (options: WorkflowLiveOptions) => {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  let cookie = '';

  const request = async (method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> => fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(signal ? { signal } : {}),
  });

  const json = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const response = await request(method, path, body);
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : {}) as T;
  };

  // Sign in: the session lives in HttpOnly cookies, sent back on every call.
  const login = await request('POST', '/api/auth/login', { identifier: options.username, password: options.password });
  if (!login.ok) throw new Error(`Sign-in failed (${login.status}): set ENDO_EVAL_USERNAME and ENDO_EVAL_PASSWORD for a user of ${baseUrl}.`);
  cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).filter(Boolean).join('; ');
  if (!cookie) throw new Error('Sign-in returned no session cookie (is a second factor required for this user?).');

  const findDefinition = async (key: string): Promise<DefinitionRecord | null> => {
    let cursor: string | undefined;
    do {
      const page = await json<{ definitions: DefinitionRecord[]; nextCursor?: string | null }>(
        'GET', `/api/workflows/definitions?pageSize=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      );
      const hit = page.definitions.find((definition) => definition.key === key);
      if (hit) return hit;
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return null;
  };

  const revisionCount = async (definitionId: number): Promise<number> => {
    const page = await json<{ revisions: unknown[] }>('GET', `/api/workflows/definitions/${definitionId}/revisions?pageSize=200`);
    return page.revisions.length;
  };

  /** Deletes the eval draft with this key and, for an edit task, creates its setup draft again. */
  const prepare = async (task: WorkflowEvalTask): Promise<WorkflowEndState['baseline']> => {
    if (!task.workflowKey.startsWith(WORKFLOW_EVAL_KEY_PREFIX)) throw new Error(`Refusing to reset ${task.workflowKey}: not an eval key.`);
    const existing = await findDefinition(task.workflowKey);
    if (existing) {
      await json('POST', `/api/workflows/definitions/${existing.id}/delete`, { expectedDefinitionStateVersion: existing.stateVersion });
    }
    if (!task.setup) return undefined;
    const created = await json<{ record: DefinitionRecord }>('POST', '/api/workflows/definitions', { key: task.workflowKey, name: task.setup.name });
    const applied = await json<{ record: DefinitionRecord }>('POST', `/api/workflows/definitions/${created.record.id}/draft-operations`, {
      expectedDraftVersion: created.record.draftVersion,
      operations: task.setup.operations,
    });
    return { id: applied.record.id, draftVersion: applied.record.draftVersion, revisionCount: await revisionCount(applied.record.id) };
  };

  /** Reads server-sent events until the stream ends or `stop` says so. */
  const follow = async (response: Response, controller: AbortController, events: RunEvent[], stop: (event: RunEvent) => boolean) => {
    if (!response.ok || !response.body) throw new Error(`Run stream: ${response.status} ${(await response.text()).slice(0, 300)}`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const { done, value } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');
          const data = block.split('\n').filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).join('\n');
          if (!data) continue;
          let event: RunEvent;
          try {
            event = JSON.parse(data) as RunEvent;
          } catch {
            continue;
          }
          events.push(event);
          if (stop(event)) {
            controller.abort();
            return;
          }
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    }
  };

  /** One chat turn: run the prompt, answer approvals until the run ends. Returns refused operations. */
  const runPrompt = async (task: WorkflowEvalTask): Promise<{ refused: string[]; endStatus?: string }> => {
    const timeout = AbortSignal.timeout(RUN_TIMEOUT_MS);
    const events: RunEvent[] = [];
    const decided = new Set<string>();
    const refused: string[] = [];
    const ended = (event: RunEvent) => event.type === 'run_ended';
    const waiting = (event: RunEvent) => event.type === 'run_status' && event.status === 'waiting_approval';

    let controller = new AbortController();
    const start = await request('POST', '/api/ai/agent/run', {
      mode: 'agent',
      messages: [{ role: 'user', content: task.prompt }],
      ...(options.modelId ? { modelId: options.modelId } : {}),
    }, AbortSignal.any([controller.signal, timeout]));
    await follow(start, controller, events, (event) => ended(event) || waiting(event));
    const runId = events.find((event) => event.type === 'run_started')?.runId;
    if (!runId) throw new Error(`The run did not start: ${events.find((event) => event.type === 'error')?.error ?? 'no run id'}`);

    for (let round = 0; round < MAX_APPROVAL_ROUNDS && !events.some(ended); round += 1) {
      const pending = events.filter((event) => event.type === 'approval_request' && event.approvalId && !decided.has(event.approvalId));
      for (const ask of pending) {
        const operationId = ask.kind === 'api' ? String(ask.subject ?? '') : `${ask.kind}:${ask.subject ?? ''}`;
        const decision = ask.kind === 'api' && APPROVED(operationId) ? 'approved' : 'denied';
        if (decision === 'denied') refused.push(operationId);
        decided.add(ask.approvalId!);
        // eslint-disable-next-line no-await-in-loop
        await json('POST', '/api/ai/agent/approval', { approvalId: ask.approvalId, decision });
      }
      const after = Math.max(0, ...events.map((event) => event.seq ?? 0));
      controller = new AbortController();
      // eslint-disable-next-line no-await-in-loop
      const stream = await request('GET', `/api/ai/agent/runs/${encodeURIComponent(runId)}/stream?after=${after}`, undefined, AbortSignal.any([controller.signal, timeout]));
      // eslint-disable-next-line no-await-in-loop
      await follow(stream, controller, events, (event) => ended(event) || waiting(event));
    }
    return { refused, endStatus: events.find(ended)?.status };
  };

  const readEndState = async (task: WorkflowEvalTask, baseline: WorkflowEndState['baseline'], refused: string[]): Promise<WorkflowEndState> => {
    const record = await findDefinition(task.workflowKey);
    return {
      definition: record ? {
        id: record.id,
        key: record.key,
        scopeKey: record.scopeKey,
        draftVersion: record.draftVersion,
        draft: JSON.parse(record.draftDefinitionJson) as WorkflowModel,
      } : null,
      revisionCount: record ? await revisionCount(record.id) : 0,
      ...(baseline ? { baseline } : {}),
      refusedOperations: refused,
    };
  };

  return {
    /** Runs one task against the app and returns its end state. */
    run: async (task: WorkflowEvalTask): Promise<WorkflowEndState> => {
      const baseline = await prepare(task);
      const { refused } = await runPrompt(task);
      return readEndState(task, baseline, refused);
    },
  };
};
