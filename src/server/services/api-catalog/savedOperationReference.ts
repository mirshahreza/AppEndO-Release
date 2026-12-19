import type {
  SavedOperationReference,
  SavedOperationReferenceCheck,
} from '../../../shared/api/contracts/api-catalog/types';
import { logger } from '../../../core/logging/Logger';
import { dispatchNotification } from '../notifications/notificationDispatch';
import { isApiCatalogEnabled } from './apiCatalogEnabled';
import { awaitBuiltInOperationsRegistered } from './builtInOperations';
import { contractHash, operationContract } from './operationContract';
import { getOperationExecutor, type OperationExecutor, type SavedOperationReferenceOwner } from './operationExecutor';
import type { OperationDefinition } from './operationRegistry';
import { ensureRuntimeOperationsFresh } from './runtimeOperations';

/**
 * #31 Phase 2, decision 25 — an operation saved to run later (a scheduled action, an agent step in
 * a workflow, a verified query). Save it with `createSavedOperationReference`; just before it runs,
 * call `validateSavedOperationReference`; on a mismatch do not run it, mark the run skipped with the
 * reason and call `notifySavedOperationMismatch`. See docs/standards/ai-mcp.md §Operation versioning.
 */

export type { SavedOperationReferenceOwner };

/** The reference to store at save time: the operation's current contract travels with it. */
export const createSavedOperationReference = (
  operation: OperationDefinition,
  args: Record<string, unknown>,
  savedAt: Date = new Date(),
): SavedOperationReference => {
  const contract = operationContract(operation);
  return {
    operationId: operation.id,
    arguments: { ...args },
    contract,
    contractHash: contractHash(contract),
    savedAt: savedAt.toISOString(),
  };
};

const resolveLiveExecutor = async (): Promise<OperationExecutor> => {
  await awaitBuiltInOperationsRegistered();
  await ensureRuntimeOperationsFresh();
  return getOperationExecutor(isApiCatalogEnabled);
};

/** Checks a saved reference against the live catalog, as its owner. Runs nothing. */
export const validateSavedOperationReference = async (
  reference: SavedOperationReference,
  owner: SavedOperationReferenceOwner,
  executor?: OperationExecutor,
): Promise<SavedOperationReferenceCheck> => (executor ?? (await resolveLiveExecutor())).checkSavedReference(reference, owner);

export const SAVED_OPERATION_MISMATCH_EVENT_TYPE = 'api_catalog.saved_operation';

const REASON_TEXT: Record<Extract<SavedOperationReferenceCheck, { ok: false }>['reason'], string> = {
  missing: 'the operation no longer exists',
  breaking_change: 'the operation changed in a way the saved task cannot follow',
  not_visible: 'you can no longer run this operation',
  invalid_arguments: 'the saved arguments no longer fit the operation',
};

export type SavedOperationMismatchNotice = {
  /** What was skipped, for the title: for example the scheduled task's name. */
  taskLabel?: string;
  /** Where the owner fixes it. */
  href?: string | null;
};

/**
 * Tells the owner a saved task did not run because its operation reference no longer matches,
 * through the user notification path (Personal Inbox, plus email when the user chose it).
 */
export const notifySavedOperationMismatch = async (
  owner: Pick<SavedOperationReferenceOwner, 'userId'>,
  reference: SavedOperationReference,
  result: Extract<SavedOperationReferenceCheck, { ok: false }>,
  notice: SavedOperationMismatchNotice = {},
): Promise<void> => {
  const label = notice.taskLabel?.trim() || reference.operationId;
  try {
    await dispatchNotification({
      userId: owner.userId,
      title: `A saved task did not run: ${label}`,
      body: [
        `It calls ${reference.operationId}, and ${REASON_TEXT[result.reason]}.`,
        ...result.detail.map((line) => `- ${line}`),
        'Save it again against the current operation, or choose its replacement.',
      ].join('\n'),
      severity: 'warning',
      href: notice.href ?? null,
      eventType: SAVED_OPERATION_MISMATCH_EVENT_TYPE,
      metadata: {
        operationId: reference.operationId,
        reason: result.reason,
        detail: result.detail,
        savedContractHash: reference.contractHash,
      },
    });
  } catch (error) {
    logger.error('SavedOperationReference', `Failed to notify user of a skipped saved task: ${error instanceof Error ? error.message : String(error)}`, {
      operationId: reference.operationId,
      userId: owner.userId,
    });
  }
};
