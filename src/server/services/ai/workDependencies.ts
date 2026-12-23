import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { SCHEDULED_CORE_EVENTS } from '../../../shared/api/contracts/ai/scheduledAction';
import type { DelegatedGrantOperation } from '../../../shared/api/contracts/ai/delegatedGrant';
import { compareContracts, operationContract, operationContractHash } from '../api-catalog/operationContract';
import { operationRegistry, type OperationDefinition } from '../api-catalog/operationRegistry';

/**
 * #203 — work a user left to the assistant lives longer than the package it was made with. When
 * the package is disabled, removed or changed, the work waits and its user is told.
 */
export type WorkDependencyProblem = 'package_missing' | 'breaking_change';

/** Whether the operation asks for something else than what the user allowed. */
export const hasBreakingChange = (allowed: Pick<DelegatedGrantOperation, 'contract' | 'contractHash'>, operation: OperationDefinition): boolean => (
  operationContractHash(operation) !== allowed.contractHash
    && compareContracts(allowed.contract, operationContract(operation)).breaking.length > 0
);

/** What keeps this work from running now; null when all it needs is there. */
export const workDependencyProblem = (work: {
  operations: readonly DelegatedGrantOperation[];
  skillId?: string | null;
  eventType?: string | null;
}): WorkDependencyProblem | null => {
  const operations = work.operations.map((item) => ({ item, operation: operationRegistry.get(item.operationId) }));
  if (operations.some(({ operation }) => !operation)) return 'package_missing';
  if (work.skillId && !agentRegistry.getSkill(work.skillId)) return 'package_missing';
  if (work.eventType && !(SCHEDULED_CORE_EVENTS as readonly string[]).includes(work.eventType) && !agentRegistry.getEvent(work.eventType)) return 'package_missing';
  return operations.some(({ item, operation }) => hasBreakingChange(item, operation!)) ? 'breaking_change' : null;
};

export const WORK_DEPENDENCY_MESSAGES: Record<WorkDependencyProblem, string> = {
  package_missing: 'Something this work needs is not installed or is turned off.',
  breaking_change: 'Something this work uses has changed since you allowed it. Renew the permission in "Left to the assistant", then resume the work.',
};
