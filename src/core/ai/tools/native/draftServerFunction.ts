import type { NativeToolDefinition } from '../ToolRegistry';
import { resolveServerFunctionDraftMetadata } from '../../serverFunctionManualParity';
import { resolveServerFunctionDraftOperation } from '../../serverFunctionDraftOperation';
import { normalizeSandboxSource } from '../../../../shared/server-functions/sandboxSourceNormalize';
import type { ToolExecutionContext } from '../../agent/types';
import { createDraftId, findServerFunctionDraftByFunctionId, upsertServerFunctionDraft } from './agentDraftStore';

export const DRAFT_SERVER_FUNCTION_TOOL_NAME = 'draft_server_function';

export const resolveDraftServerFunctionId = (
  name: string,
  folder?: string,
  existingFunctionId?: string,
): string => resolveServerFunctionDraftMetadata({
  name,
  folder,
  functionId: existingFunctionId,
}).functionId;

const loadExistingManagedFunction = async (functionId: string) => {
  try {
    const { findManagedFunctionById } = await import('../../../../server/domain/functions/functionRepository');
    return await findManagedFunctionById(functionId);
  } catch {
    // Best-effort: a missing store or record means a new function.
    return null;
  }
};

export const executeDraftServerFunction = async (
  args: Record<string, unknown>,
  context: ToolExecutionContext = {},
) => {
  const name = typeof args.name === 'string' ? args.name.trim() : '';
  if (!name) {
    return { ok: false as const, summary: 'Function name is required.', error: 'missing_name' };
  }

  const source = typeof args.source === 'string' ? args.source : '';
  if (!source.trim()) {
    return { ok: false as const, summary: 'Function source code is required.', error: 'missing_source' };
  }

  const pageFunctionId = context.pageContext?.functionId?.trim();
  const explicitFunctionId = typeof args.functionId === 'string' ? args.functionId.trim() : '';
  const stringArg = (key: string): string | undefined => (
    typeof args[key] === 'string' && (args[key] as string).trim() ? (args[key] as string) : undefined
  );

  // An update that omits route fields keeps the existing function's folder, method and path.
  // Without this, a patch that only sent functionId + source fell back to general/GET and the
  // apply moved the function to a new route (MQA-5 WF-2).
  const existing = explicitFunctionId.includes('.')
    ? await loadExistingManagedFunction(explicitFunctionId)
    : null;

  const metadata = resolveServerFunctionDraftMetadata({
    name,
    folder: stringArg('folder') ?? existing?.folder,
    method: stringArg('method') ?? existing?.method,
    path: stringArg('path') ?? existing?.path,
    testPayload: stringArg('testPayload') ?? existing?.test_payload ?? undefined,
    functionId: explicitFunctionId || undefined,
  });
  const normalizedSource = normalizeSandboxSource(source);
  const draftId = createDraftId();
  const { operation, baseFunctionId } = resolveServerFunctionDraftOperation({
    targetFunctionId: metadata.functionId,
    pageFunctionId,
    explicitFunctionId: explicitFunctionId || undefined,
  });

  const existingDraft = findServerFunctionDraftByFunctionId(metadata.functionId);
  let beforeSource = existingDraft?.beforeSource;
  if (!beforeSource && operation === 'update') {
    const baseline = existing?.id === metadata.functionId
      ? existing
      : await loadExistingManagedFunction(metadata.functionId);
    if (baseline?.code) {
      beforeSource = baseline.code;
    }
  }

  const draft = upsertServerFunctionDraft({
    kind: 'server_function',
    id: draftId,
    functionId: metadata.functionId,
    name: metadata.name,
    folder: metadata.folder,
    method: metadata.method,
    path: metadata.path,
    testPayload: metadata.testPayload,
    source: normalizedSource,
    beforeSource,
    baseFunctionId,
    operation,
  });

  return {
    ok: true as const,
    summary: `Drafted server function "${metadata.name}" (${metadata.functionId}) at ${metadata.path}. It does not exist until the user accepts.`,
    data: {
      draftId: draft.id,
      functionId: draft.functionId,
      name: draft.name,
      folder: draft.folder,
      method: draft.method,
      path: draft.path,
      lineCount: draft.source.split(/\r?\n/).length,
    },
    artifacts: [{ kind: 'draft' as const, id: draft.id, label: draft.name }],
  };
};

export const draftServerFunctionTool: NativeToolDefinition = {
  name: DRAFT_SERVER_FUNCTION_TOOL_NAME,
  description: 'Drafts a managed Server Function through the same path as the Server Functions UI Save (workspace/server-functions/custom). Use when creating or updating API handlers — never use draft_file_patch for functions. Returns draftId, functionId, route metadata, and a draft artifact. Example: draft_server_function({ name: "sum-two-numbers", folder: "math", method: "POST", source: "<handler ts>" }).',
  group: 'draft',
  parameters: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Function slug/name (e.g. sum-two-numbers)' },
      source: { type: 'string', description: 'Full TypeScript sandbox source (global req/res + async function handler — export default is auto-normalized)' },
      folder: { type: 'string', description: 'API folder segment (e.g. math, users). Default: general' },
      method: { type: 'string', description: 'HTTP method: GET | POST | PUT | DELETE | PATCH' },
      path: { type: 'string', description: 'Route path. Default: /api/{folder}/{name}' },
      testPayload: { type: 'string', description: 'JSON test payload for Test Console — put body fields at root (e.g. { "a": 1, "b": 2 }); use params/query only for path/query params' },
      functionId: { type: 'string', description: 'Existing managed id (folder.name) when patching; omitted folder, method and path keep the existing values' },
    },
    required: ['name', 'source'],
  },
  execute: executeDraftServerFunction,
};
