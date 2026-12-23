import {
  BUILT_IN_CATALOG_ID,
  RUNTIME_CATALOG_ID,
  type ApiCatalogCallApproval,
  type ApiCatalogCallOutcome,
  type OperationRisk,
  type OperationSource,
  type SavedOperationReference,
  type SavedOperationReferenceCheck,
} from '../../../shared/api/contracts/api-catalog/types';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { APPROVAL_REQUIRED_SUMMARY, isApprovedToolCall, type EndoApprovalAsk } from '../../../core/ai/tools/native/endoApprovalBroker';
import type { EndoApprovalForm, EndoApprovalFormField, EndoFormOffer } from '../../../shared/api/contracts/ai/agentTypes';
import { validateJsonSchema } from '../../utils/jsonSchemaValidate';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import { isPluginRuntimeEnabled } from '../../domain/package-domain/installStateRepository';
import {
  checkOperationVisibility,
  effectiveRisk,
  operationRegistry,
  runOperation,
  type CatalogState,
  type DispatchRequest,
  type DispatchResponse,
  type OperationDefinition,
  type OperationOverride,
  type OperationRegistry,
  type RouteAccessChecker,
} from './operationRegistry';
import { isSecretOperationField, SECRET_NAME_PATTERN } from './operationSecrets';
import { createRouteAccessChecker } from './routeAccess';
import { dispatchInProcess, resolveDispatchIdentity, type DispatchIdentity } from './inProcessDispatch';
import {
  DelegatedGrantRefusedError,
  grantRefusalFor,
  grantRefusalMessage,
  markDelegatedGrantUsed,
  openCurrentRunGrant,
  recordDelegatedGrantRefusal,
  runMayWriteUnasked,
  type OpenDelegatedGrant,
} from '../ai/delegatedGrants.service';
import { AGENT_STOPPED_MESSAGE, readActiveAgentStops, stopThatHolds } from '../ai/agentStopGate';
import { mcpClientRefusalFor, McpClientRefusedError, openCurrentMcpClient, type OpenMcpClient } from '../ai/mcpClients.service';
import { applyPreApproval } from '../ai/grantPreApproval';
import { currentRunAttribution } from '../../../core/ai/agent/runAttribution';
import type { DelegatedGrantRefusal } from '../../../shared/api/contracts/ai/delegatedGrant';
import { searchOperations } from './operationSearch';
import {
  operationSourceForAudience,
  operationVisibleToAudience,
  type AssistantAudienceScope,
} from '../../../shared/api/contracts/ai/assistantAudience';
import { operationTitleTexts } from './operationText';
import { loadOperationSourceIndex, type OperationSourceIndex } from './operationSources';
import { compareContracts, operationContractHash, operationContract } from './operationContract';
import { describeQuotaRefusal, getCallLimits, isValidIdempotencyKey, type CallLimits } from './apiCatalogCallLimits.service';

/**
 * #321 — run_operation / find_operations behind the tools (specs/api-catalog/plan.md §4).
 * Order per call: visible (R2) → arguments valid (R5) → call quota (#582) → idempotency key for
 * write/sensitive (#582) → approval for write/sensitive (R3) → one or more in-process requests as the
 * user (R1) → redacted, capped result (R9/R10) → call log (R8).
 */

export const OPERATION_RESULT_MAX_CHARS = 20_000;

/** #31 decision 26 — run_operation / offer_form on a Studio-only operation from a product portal. */
const STUDIO_ONLY_OPERATION_MESSAGE = 'This operation is for Studio and is not available in this portal.';

const REDACTED = '***';

export type OperationCaller = {
  principal: FunctionDocAccessPrincipal;
  actorUserId?: number;
  /** Ask mode runs read operations only. */
  readOnly?: boolean;
  chatSessionId?: string | null;
  /** #31 decision 26 — Studio or product portal: a product portal sees no Studio-only operation. */
  audience?: AssistantAudienceScope;
};

export type OperationExecutorDeps = {
  registry: OperationRegistry;
  loadCatalogState: () => Promise<CatalogState>;
  loadOverrides: () => Promise<Map<string, OperationOverride>>;
  canAccessRoute: RouteAccessChecker;
  resolveIdentity: (actorUserId: number | undefined) => DispatchIdentity | null;
  dispatch: (identity: DispatchIdentity, request: DispatchRequest) => Promise<DispatchResponse>;
  /**
   * #243 — the grant of the background run this call belongs to, read again for every call; null
   * for a run without one. A run with a grant acts only through it, whatever request is around.
   */
  openGrant?: (actorUserId: number | undefined) => Promise<OpenDelegatedGrant | null>;
  /** #203 — the outside program this call belongs to, read again for every call; null for any other call. */
  openMcpClient?: () => Promise<OpenMcpClient | null>;
  onGrantUsed?: (grantId: string) => Promise<void>;
  /**
   * #243 — writes this run may still do under the grant without asking; `reserve` takes one.
   * Left out, every write asks.
   */
  unaskedWrites?: (grantId: string, reserve: boolean) => Promise<boolean>;
  onGrantRefused?: (grantId: string, reason: DelegatedGrantRefusal, actorUserId: number | undefined, operationId?: string) => Promise<void>;
  writeCallLog: (row: Parameters<typeof apiCatalogRepository.insertCallLog>[0]) => Promise<void>;
  /** #582 — quotas and idempotency keys. Left out, neither applies. */
  limits?: CallLimits;
  /** #203 — whether an emergency stop holds this operation for this user. Read for every call. */
  isStopped?: (operationId: string, actorUserId: number | undefined) => Promise<boolean>;
  /** #31 — the page or form each operation comes from. Left out, only an operation's own `source` shows. */
  loadSources?: () => Promise<OperationSourceIndex>;
};

/** What an operation takes, in one line: a caller that guessed can correct itself without a new search. */
const acceptedArguments = ({ input }: OperationDefinition): string => {
  const fields = Object.entries(input.properties)
    .map(([name, field]) => `${name} (${field.type}${input.required?.includes(name) ? ', required' : ''})`);
  return fields.length > 0 ? `It takes only: ${fields.join(', ')}.` : 'It takes no arguments: send {}.';
};

export type RunOperationOptions = {
  /** #582 — runs a write or sensitive operation at most once per key (24 hours); ignored for reads. */
  idempotencyKey?: string;
};

export type RunOperationResult =
  | { ok: true; operationId: string; statusCode: number; data: unknown; truncated: boolean; replayed?: boolean }
  | {
    ok: false;
    operationId: string;
    error: 'unknown_operation' | 'refused' | 'invalid_arguments' | 'read_only_mode' | 'approval_required' | 'no_identity' | 'grant_refused' | 'program_refused' | 'stopped' | 'request_failed'
      | 'quota_exceeded' | 'invalid_idempotency_key' | 'idempotency_conflict' | 'idempotency_in_progress';
    message: string;
    statusCode?: number;
    details?: unknown;
  };

export type FoundOperation = {
  id: string;
  summary: string;
  purpose: string;
  risk: OperationRisk;
  lookupFor?: string;
  input: OperationDefinition['input'];
  /** The page or form the operation comes from, when one exists. */
  source?: OperationSource;
};

/** #31 decision 25 — whose saved reference it is: visibility is checked as this user. */
export type SavedOperationReferenceOwner = {
  userId: number;
  principal: FunctionDocAccessPrincipal;
};

export type OfferFormResult =
  | { ok: true; offer: EndoFormOffer }
  | { ok: false; error: 'unknown_operation' | 'refused' | 'no_form'; message: string };

export const redactArguments = (operation: OperationDefinition, args: Record<string, unknown>): Record<string, unknown> => {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) output[key] = isSecretOperationField(key, operation) ? REDACTED : value;
  return output;
};

/** Removes secret-looking keys from a response body at any depth. */
export const redactResponse = (value: unknown, depth = 0): unknown => {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redactResponse(item, depth + 1));
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SECRET_NAME_PATTERN.test(key) && (typeof item === 'string' || typeof item === 'number') ? REDACTED : redactResponse(item, depth + 1);
  }
  return output;
};

/**
 * #31 (decision 18) — the operation's input as the approval form, pre-filled with the model's
 * arguments. Secret values never go to the client. Array and object fields are not in the form;
 * the run keeps the model's values for them.
 */
export const buildApprovalForm = (
  operation: OperationDefinition,
  args: Record<string, unknown>,
  missing: string[] = [],
): EndoApprovalForm => {
  const required = new Set(operation.input.required ?? []);
  const fields: EndoApprovalFormField[] = [];
  const values: Record<string, unknown> = {};
  for (const [name, property] of Object.entries(operation.input.properties)) {
    if (property.type === 'array' || property.type === 'object') continue;
    const secret = isSecretOperationField(name, operation);
    fields.push({
      name,
      type: property.type,
      description: property.description,
      required: required.has(name),
      ...(property.enum ? { enum: [...property.enum] } : {}),
      ...(secret ? { secret: true } : {}),
    });
    if (!secret && args[name] !== undefined) values[name] = args[name];
  }
  return { fields, values, ...(missing.length > 0 ? { missing } : {}) };
};

const sortedJson = (value: Record<string, unknown>): string => (
  JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))))
);

export type ApprovedArgumentsResult =
  | { ok: true; arguments: Record<string, unknown>; edited: boolean; redacted: Record<string, unknown> }
  | { ok: false; message: string };

/**
 * #31 (decision 18) — the arguments the user approved on the form: the run's values for secret
 * fields left empty and for fields not in the form, unknown keys dropped, then checked against
 * the operation input. The operation itself never changes.
 */
export const mergeApprovedArguments = (
  operation: OperationDefinition,
  originalArgs: Record<string, unknown>,
  userArgs: Record<string, unknown>,
): ApprovedArgumentsResult => {
  const form = buildApprovalForm(operation, originalArgs);
  const formFields = new Map(form.fields.map((field) => [field.name, field]));
  const merged: Record<string, unknown> = {};
  for (const name of Object.keys(operation.input.properties)) {
    const field = formFields.get(name);
    const given = userArgs[name];
    const empty = given === undefined || given === null || given === '';
    if (!field) {
      if (originalArgs[name] !== undefined) merged[name] = originalArgs[name];
    } else if (field.secret && empty) {
      if (originalArgs[name] !== undefined) merged[name] = originalArgs[name];
    } else if (!empty) {
      merged[name] = given;
    }
  }
  const validation = validateJsonSchema(operation.input, merged);
  if (!validation.valid) {
    return { ok: false, message: `The arguments do not match the operation input: ${validation.errors.join('; ')}` };
  }
  return {
    ok: true,
    arguments: merged,
    edited: sortedJson(merged) !== sortedJson(originalArgs),
    redacted: redactArguments(operation, merged),
  };
};

/** The first items of the list that fit the budget, in characters of JSON. */
const itemsThatFit = (items: readonly unknown[], budget: number): unknown[] => {
  const kept: unknown[] = [];
  let used = 0;
  for (const item of items) {
    used += JSON.stringify(item ?? null).length + 1;
    if (used > budget) break;
    kept.push(item);
  }
  return kept;
};

/** A list too long for the chat loses its last rows, not its shape: the total next to it stays. */
const capList = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    const kept = itemsThatFit(value, OPERATION_RESULT_MAX_CHARS - 2);
    return kept.length > 0 ? kept : null;
  }
  if (!value || typeof value !== 'object') return null;
  const lists = Object.entries(value).filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]));
  if (lists.length !== 1) return null;
  const [key, items] = lists[0]!;
  const rest = JSON.stringify({ ...value, [key]: [] }).length;
  const kept = itemsThatFit(items, OPERATION_RESULT_MAX_CHARS - rest);
  return kept.length > 0 ? { ...value, [key]: kept } : null;
};

export const capResult = (value: unknown): { data: unknown; truncated: boolean } => {
  const serialized = JSON.stringify(value ?? null);
  if (serialized.length <= OPERATION_RESULT_MAX_CHARS) return { data: value, truncated: false };
  const list = capList(value);
  if (list) return { data: list, truncated: true };
  return { data: `${serialized.slice(0, OPERATION_RESULT_MAX_CHARS)}…`, truncated: true };
};

const errorMessageOf = (body: unknown): string => {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    for (const key of ['message', 'error', 'detail']) {
      if (typeof record[key] === 'string' && record[key]) return record[key] as string;
    }
  }
  return typeof body === 'string' && body ? body.slice(0, 500) : 'The request failed.';
};

const preApprovedArguments = (grant: OpenDelegatedGrant, operationId: string, args: Record<string, unknown>) => {
  const allowed = grant.grant.operations.find((item) => item.operationId === operationId);
  return allowed ? applyPreApproval(allowed, args) : null;
};

export const createOperationExecutor = (deps: OperationExecutorDeps) => {
  type GrantedCaller = {
    caller: OperationCaller;
    grant: OpenDelegatedGrant | null;
    refused?: DelegatedGrantRefusal;
    program?: OpenMcpClient;
    programRefused?: string;
  };

  /**
   * #243 — under a grant, the caller is the grant's user as they are now, not who the run says.
   * #203 — the same for an outside program: the caller is the user of its key, as they are now.
   */
  const underGrant = async (caller: OperationCaller): Promise<GrantedCaller> => {
    try {
      const program = await deps.openMcpClient?.() ?? null;
      if (program) {
        return { caller: { ...caller, principal: program.principal, actorUserId: program.ownerUserId, audience: program.audience }, grant: null, program };
      }
      const grant = await deps.openGrant?.(caller.actorUserId) ?? null;
      return { caller: grant ? { ...caller, principal: grant.principal } : caller, grant };
    } catch (error) {
      if (error instanceof DelegatedGrantRefusedError) return { caller, grant: null, refused: error.reason };
      if (error instanceof McpClientRefusedError) return { caller, grant: null, programRefused: error.message };
      throw error;
    }
  };

  const visibleOperations = async (rawCaller: OperationCaller): Promise<Array<{ operation: OperationDefinition; risk: OperationRisk }>> => {
    const { caller, grant, refused, program, programRefused } = await underGrant(rawCaller);
    if (refused || programRefused) return [];
    const [catalogState, overrides] = await Promise.all([deps.loadCatalogState(), deps.loadOverrides()]);
    const visible: Array<{ operation: OperationDefinition; risk: OperationRisk }> = [];
    for (const operation of deps.registry.list()) {
      const override = overrides.get(operation.id);
      if (grant && grantRefusalFor(grant.grant, operation, effectiveRisk(operation, override))) continue;
      if (program && mcpClientRefusalFor(program, operation, effectiveRisk(operation, override))) continue;
      const check = await checkOperationVisibility({
        operation, principal: caller.principal, catalogState, override, canAccessRoute: deps.canAccessRoute,
      });
      if (check.visible) visible.push({ operation, risk: effectiveRisk(operation, override) });
    }
    return visible;
  };

  const findOperations = async (query: string, caller: OperationCaller, limit?: number): Promise<FoundOperation[]> => {
    const [allVisible, sources] = await Promise.all([visibleOperations(caller), deps.loadSources?.() ?? null]);
    const visible = allVisible.filter((item) => operationVisibleToAudience(item.operation, caller.audience));
    const riskById = new Map(visible.map((item) => [item.operation.id, item.risk]));
    return searchOperations(query, visible.map((item) => item.operation), limit).map((operation) => {
      const source = operationSourceForAudience(sources ? sources.sourceOf(operation) : operation.source, caller.audience);
      return {
        id: operation.id,
        summary: operation.summary,
        purpose: operation.purpose,
        risk: riskById.get(operation.id) ?? operation.risk,
        ...(operation.lookupFor ? { lookupFor: operation.lookupFor } : {}),
        input: operation.input,
        ...(source ? { source } : {}),
      };
    });
  };

  const run = async (
    operationId: string,
    rawArgs: unknown,
    rawCaller: OperationCaller,
    options: RunOperationOptions = {},
  ): Promise<RunOperationResult> => {
    const started = Date.now();
    const { caller, grant, refused, program, programRefused } = await underGrant(rawCaller);
    const operation = deps.registry.get(operationId);
    if (!operation) {
      return { ok: false, operationId, error: 'unknown_operation', message: 'No such operation. Use find_operations first.' };
    }
    let args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs as Record<string, unknown> : {};
    let approval: ApiCatalogCallApproval = 'none';

    const log = async (outcome: ApiCatalogCallOutcome, statusCode: number | null) => {
      if (typeof caller.actorUserId !== 'number') return;
      try {
        await deps.writeCallLog({
          userId: caller.actorUserId,
          chatSessionId: caller.chatSessionId ?? null,
          operationId,
          argsRedacted: JSON.stringify(redactArguments(operation, args)),
          approval,
          outcome,
          statusCode,
          durationMs: Date.now() - started,
          grantId: currentRunAttribution()?.grantId ?? null,
          mcpClientId: currentRunAttribution()?.mcpClientId ?? null,
        });
      } catch (error) {
        console.warn('[api-catalog] call log write failed:', error instanceof Error ? error.message : error);
      }
    };

    const refuseByGrant = async (reason: DelegatedGrantRefusal): Promise<RunOperationResult> => {
      await log('refused', null);
      const grantId = currentRunAttribution()?.grantId;
      if (grantId) {
        await deps.onGrantRefused?.(grantId, reason, caller.actorUserId, operationId).catch((error: unknown) => {
          console.warn('[api-catalog] grant refusal event failed:', error instanceof Error ? error.message : error);
        });
      }
      return { ok: false, operationId, error: 'grant_refused', message: grantRefusalMessage(reason), details: { reason } };
    };
    const refuseProgram = async (message: string): Promise<RunOperationResult> => {
      await log('refused', null);
      return { ok: false, operationId, error: 'program_refused', message };
    };
    if (programRefused) return refuseProgram(programRefused);
    if (await deps.isStopped?.(operationId, caller.actorUserId)) {
      await log('refused', null);
      return { ok: false, operationId, error: 'stopped', message: AGENT_STOPPED_MESSAGE };
    }
    if (refused) return refuseByGrant(refused);

    if (!operationVisibleToAudience(operation, caller.audience)) {
      await log('refused', null);
      return { ok: false, operationId, error: 'refused', message: STUDIO_ONLY_OPERATION_MESSAGE, details: { reason: 'studio_only' } };
    }

    const [catalogState, overrides] = await Promise.all([deps.loadCatalogState(), deps.loadOverrides()]);
    const override = overrides.get(operation.id);
    const notCovered = grant ? grantRefusalFor(grant.grant, operation, effectiveRisk(operation, override)) : null;
    if (notCovered) return refuseByGrant(notCovered);
    // #243 — a call within the user's pre-approval runs with the values they fixed, without asking.
    const preApproved = grant ? preApprovedArguments(grant, operation.id, args) : null;
    if (preApproved) args = preApproved;
    const visibility = await checkOperationVisibility({
      operation, principal: caller.principal, catalogState, override, canAccessRoute: deps.canAccessRoute,
    });
    if (!visibility.visible) {
      await log('refused', null);
      return {
        ok: false,
        operationId,
        error: 'refused',
        message: visibility.reason === 'no_access'
          ? 'You do not have access to this operation.'
          : 'This operation is not available right now.',
        details: { reason: visibility.reason },
      };
    }

    const validation = validateJsonSchema(operation.input, args);
    if (!validation.valid) {
      await log('refused', null);
      return { ok: false, operationId, error: 'invalid_arguments', message: `The arguments do not match the operation input. ${acceptedArguments(operation)}`, details: validation.errors };
    }

    const risk = effectiveRisk(operation, override);
    const programMayNot = program ? mcpClientRefusalFor(program, operation, risk) : null;
    if (programMayNot) return refuseProgram(programMayNot);
    if (risk !== 'read' && caller.readOnly) {
      await log('refused', null);
      return { ok: false, operationId, error: 'read_only_mode', message: 'Ask mode runs read operations only. Switch to Agent mode.' };
    }

    const limits = deps.limits;
    const userId = caller.actorUserId;
    if (limits && typeof userId === 'number') {
      const quota = await limits.checkQuota('operation', { userId, roles: caller.principal.roles }, operation.id);
      if (!quota.allowed) {
        await log('refused', null);
        return {
          ok: false,
          operationId,
          error: 'quota_exceeded',
          message: describeQuotaRefusal(quota),
          details: { quotaId: quota.quotaId, maxCalls: quota.maxCalls, windowSeconds: quota.windowSeconds },
        };
      }
    }

    // #582 — a change sent with a key runs once; a repeat returns the first result.
    let idempotencyToken: string | null = null;
    const releaseKey = async () => {
      if (!idempotencyToken || !limits) return;
      const token = idempotencyToken;
      idempotencyToken = null;
      try {
        await limits.releaseIdempotent(token);
      } catch (error) {
        console.warn('[api-catalog] idempotency key release failed:', error instanceof Error ? error.message : error);
      }
    };
    if (options.idempotencyKey !== undefined && risk !== 'read' && limits && typeof userId === 'number') {
      if (!isValidIdempotencyKey(options.idempotencyKey)) {
        await log('refused', null);
        return {
          ok: false,
          operationId,
          error: 'invalid_idempotency_key',
          message: 'idempotencyKey must be 8-128 letters, digits, dots, colons, dashes or underscores.',
        };
      }
      const begun = await limits.beginIdempotent({ userId, scope: operation.id, key: options.idempotencyKey, args });
      if (begun.kind === 'conflict') {
        await log('refused', null);
        return {
          ok: false,
          operationId,
          error: 'idempotency_conflict',
          message: 'This idempotency key was already used with different arguments. Nothing was changed.',
        };
      }
      if (begun.kind === 'in_progress') {
        await log('refused', null);
        return {
          ok: false,
          operationId,
          error: 'idempotency_in_progress',
          message: 'A call with this idempotency key is still running. Nothing was changed.',
        };
      }
      if (begun.kind === 'replay') {
        await log('replayed', begun.result.statusCode);
        const stored = (begun.result.payload ?? {}) as { data?: unknown; truncated?: boolean };
        return {
          ok: true,
          operationId,
          statusCode: begun.result.statusCode,
          data: stored.data ?? null,
          truncated: stored.truncated === true,
          replayed: true,
        };
      }
      idempotencyToken = begun.token;
    }

    // #31 — a write or sensitive call runs only as a call the user approved (`approvalAsk` asked
    // before it ran; the run waited for the decision). #203 — a key that may write is that approval,
    // given ahead for what `mcpClientRefusalFor` lets through.
    if (risk !== 'read') {
      const unasked = program !== undefined
        || (!isApprovedToolCall() && preApproved !== null && await deps.unaskedWrites?.(grant!.grant.id, true) === true);
      if (!unasked && !isApprovedToolCall()) {
        approval = 'denied';
        await releaseKey();
        await log('refused', null);
        return { ok: false, operationId, error: 'approval_required', message: APPROVAL_REQUIRED_SUMMARY };
      }
      approval = unasked ? 'pre_approved' : 'approved';
    }

    const identity = program ? program.identity() : grant ? grant.identity() : deps.resolveIdentity(caller.actorUserId);
    if (!identity) {
      await releaseKey();
      await log('refused', null);
      return { ok: false, operationId, error: 'no_identity', message: 'Operations run only inside a signed-in chat.' };
    }

    if (grant) await deps.onGrantUsed?.(grant.grant.id);

    try {
      const response = await runOperation(operation, args, { dispatch: (request) => deps.dispatch(identity, request) });
      const ok = response.statusCode >= 200 && response.statusCode < 300;
      await log(ok ? 'ok' : 'error', response.statusCode);
      if (!ok) {
        await releaseKey();
        return {
          ok: false,
          operationId,
          error: 'request_failed',
          statusCode: response.statusCode,
          message: errorMessageOf(response.body),
        };
      }
      const { data, truncated } = capResult(redactResponse(response.body));
      if (idempotencyToken && limits) {
        try {
          await limits.completeIdempotent(idempotencyToken, { statusCode: response.statusCode, payload: { data, truncated } });
        } catch (error) {
          console.warn('[api-catalog] idempotency key store failed:', error instanceof Error ? error.message : error);
        }
        idempotencyToken = null;
      }
      return { ok: true, operationId, statusCode: response.statusCode, data, truncated };
    } catch (error) {
      await releaseKey();
      await log('error', null);
      return { ok: false, operationId, error: 'request_failed', message: error instanceof Error ? error.message : 'The request failed.' };
    }
  };

  /**
   * #31 — asked before a run_operation call runs: a visible write or sensitive operation needs the
   * user's approval. Anything `run` refuses anyway (unknown, not visible, bad arguments, Ask mode)
   * asks nothing. Decision 18: the ask carries the operation's input as a form, pre-filled with the
   * model's arguments; arguments that lack only required fields ask the user to fill them in, for
   * read operations too.
   */
  const approvalAsk = async (operationId: string, rawArgs: unknown, rawCaller: OperationCaller): Promise<EndoApprovalAsk | null> => {
    const { caller, grant, refused, program, programRefused } = await underGrant(rawCaller);
    // #203 — an outside program has nobody to ask: `run` decides.
    if (refused || program || programRefused) return null;
    const operation = deps.registry.get(operationId);
    if (!operation || !operationVisibleToAudience(operation, caller.audience)) return null;
    if (await deps.isStopped?.(operationId, caller.actorUserId)) return null;
    let args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs as Record<string, unknown> : {};
    const [catalogState, overrides] = await Promise.all([deps.loadCatalogState(), deps.loadOverrides()]);
    const override = overrides.get(operation.id);
    const visibility = await checkOperationVisibility({
      operation, principal: caller.principal, catalogState, override, canAccessRoute: deps.canAccessRoute,
    });
    if (!visibility.visible) return null;
    const risk = effectiveRisk(operation, override);
    // #243 — nothing to ask about what the grant does not cover: `run` refuses it.
    if (grant && grantRefusalFor(grant.grant, operation, risk)) return null;
    if (risk !== 'read' && caller.readOnly) return null;
    // #243 — within the pre-approval nothing is asked, until the run has used up its unasked writes.
    const preApproved = grant && risk !== 'read' ? preApprovedArguments(grant, operation.id, args) : null;
    if (preApproved) {
      args = preApproved;
      if (validateJsonSchema(operation.input, args).valid && await deps.unaskedWrites?.(grant!.grant.id, false) === true) return null;
    }
    let missing: string[] = [];
    if (!validateJsonSchema(operation.input, args).valid) {
      // Only missing required fields can be asked for; any other mistake is refused by `run`.
      if (!validateJsonSchema({ ...operation.input, required: [] }, args).valid) return null;
      missing = (operation.input.required ?? []).filter((name) => args[name] === undefined);
      // The form has no array or object fields: such a missing field is the model's to send.
      const fillable = (name: string) => !['array', 'object'].includes(operation.input.properties[name]?.type ?? 'object');
      if (missing.length === 0 || !missing.every(fillable)) return null;
    } else if (risk === 'read') {
      return null;
    }
    return {
      kind: 'api',
      subject: operation.id,
      titleKey: operation.titleKey,
      ...(operationTitleTexts(operation) ? { titleTexts: operationTitleTexts(operation) } : {}),
      form: buildApprovalForm(operation, args, missing),
    };
  };

  /**
   * #31 (decision 18) — offer_form: an operation the caller may run that has a form on a published
   * page. Runs nothing. The offer carries the model's arguments for the operation's input fields
   * only, secret fields left out, so the form opens pre-filled with what the user already said.
   */
  const offerForm = async (operationId: string, rawArgs: unknown, caller: OperationCaller): Promise<OfferFormResult> => {
    const operation = deps.registry.get(operationId);
    if (!operation) {
      return { ok: false, error: 'unknown_operation', message: 'No such operation. Use find_operations first.' };
    }
    if (!operationVisibleToAudience(operation, caller.audience)) {
      return { ok: false, error: 'refused', message: STUDIO_ONLY_OPERATION_MESSAGE };
    }
    const [catalogState, overrides, sources] = await Promise.all([
      deps.loadCatalogState(), deps.loadOverrides(), deps.loadSources?.() ?? null,
    ]);
    const visibility = await checkOperationVisibility({
      operation, principal: caller.principal, catalogState, override: overrides.get(operation.id), canAccessRoute: deps.canAccessRoute,
    });
    if (!visibility.visible) {
      return { ok: false, error: 'refused', message: 'This operation is not available to the user. Continue in chat.' };
    }
    // The route the form calls: the first of the operation's routes a published form binds.
    let found: { source: OperationSource; route: OperationDefinition['routes'][number] } | null = null;
    for (const route of operation.routes) {
      // #31 decision 26 — in a product portal only a form of that portal is offered.
      const source = operationSourceForAudience(
        sources ? sources.sourceOf({ routes: [route], source: operation.source }) : operation.source,
        caller.audience,
      );
      if (source?.kind === 'form') {
        found = { source, route };
        break;
      }
    }
    if (!found) {
      return { ok: false, error: 'no_form', message: 'This operation has no form. Continue in chat with run_operation.' };
    }
    const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs as Record<string, unknown> : {};
    const values: Record<string, unknown> = {};
    for (const name of Object.keys(operation.input.properties)) {
      if (args[name] !== undefined && !isSecretOperationField(name, operation)) values[name] = args[name];
    }
    return {
      ok: true,
      offer: {
        operationId: operation.id,
        titleKey: operation.titleKey,
        ...(operationTitleTexts(operation) ? { titleTexts: operationTitleTexts(operation) } : {}),
        source: found.source,
        endpoint: { method: found.route.method, path: found.route.path },
        values,
      },
    };
  };

  /**
   * #31 Phase 2, decision 25 — checked just before a saved reference runs: the operation still
   * exists, its contract is the saved one or changed only additively, the owner may still see it
   * (same check as run_operation), and the saved arguments fit the current input. Runs nothing.
   */
  const checkSavedReference = async (
    reference: SavedOperationReference,
    owner: SavedOperationReferenceOwner,
  ): Promise<SavedOperationReferenceCheck> => {
    const operation = deps.registry.get(reference.operationId);
    if (!operation) {
      return { ok: false, reason: 'missing', detail: [`operation ${reference.operationId} no longer exists`] };
    }
    if (operationContractHash(operation) !== reference.contractHash) {
      const { breaking } = compareContracts(reference.contract, operationContract(operation));
      if (breaking.length > 0) return { ok: false, reason: 'breaking_change', detail: breaking };
    }
    const [catalogState, overrides] = await Promise.all([deps.loadCatalogState(), deps.loadOverrides()]);
    const visibility = await checkOperationVisibility({
      operation, principal: owner.principal, catalogState, override: overrides.get(operation.id), canAccessRoute: deps.canAccessRoute,
    });
    if (!visibility.visible) return { ok: false, reason: 'not_visible', detail: [visibility.reason] };
    const validation = validateJsonSchema(operation.input, reference.arguments);
    if (!validation.valid) return { ok: false, reason: 'invalid_arguments', detail: validation.errors };
    return { ok: true };
  };

  return { findOperations, run, visibleOperations, approvalAsk, offerForm, checkSavedReference };
};

export type OperationExecutor = ReturnType<typeof createOperationExecutor>;

export const loadCatalogStateFromStore = async (enabled: boolean): Promise<CatalogState> => {
  const catalogs = await apiCatalogRepository.listCatalogs();
  // A product catalog counts only while its package is installed and enabled (#321 wave 3).
  const attached = new Set(catalogs
    .filter((row) => row.attached && (!row.packageId || isPluginRuntimeEnabled(row.packageId)))
    .map((row) => row.id));
  if (catalogs.length === 0) attached.add(BUILT_IN_CATALOG_ID);
  // #31 — runtime operations have no catalog row; route access over the functions decides per user.
  attached.add(RUNTIME_CATALOG_ID);
  return { enabled, attachedCatalogIds: attached };
};

let defaultExecutor: OperationExecutor | null = null;

/** The live executor: real registry, tables, approval broker and in-process dispatch. */
export const getOperationExecutor = (isLayerEnabled: () => boolean): OperationExecutor => {
  if (!defaultExecutor) {
    defaultExecutor = createOperationExecutor({
      registry: operationRegistry,
      loadCatalogState: () => loadCatalogStateFromStore(isLayerEnabled()),
      loadOverrides: () => apiCatalogRepository.listOverrides(),
      canAccessRoute: createRouteAccessChecker(),
      resolveIdentity: (actorUserId) => resolveDispatchIdentity(actorUserId),
      dispatch: (identity, request) => dispatchInProcess(identity, request),
      openGrant: openCurrentRunGrant,
      openMcpClient: openCurrentMcpClient,
      onGrantUsed: markDelegatedGrantUsed,
      unaskedWrites: runMayWriteUnasked,
      onGrantRefused: recordDelegatedGrantRefusal,
      writeCallLog: (row) => apiCatalogRepository.insertCallLog(row),
      limits: getCallLimits(),
      isStopped: async (operationId, userId) => stopThatHolds(await readActiveAgentStops(), { userId, operationIds: [operationId] }) !== null,
      loadSources: loadOperationSourceIndex,
    });
  }
  return defaultExecutor;
};
