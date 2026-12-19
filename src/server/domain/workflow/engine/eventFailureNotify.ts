import { fromId, toId } from '../workflowDbValues';
import { ingestWorkflowEvent } from './eventIngressService';
import type { JsonValue } from '../awm/types';
import { logger } from '../../../../core/logging/Logger';
import { getWorkflowDefinitionModel, getWorkflowInstanceModel, getWorkflowRevisionModel } from '../workflowSequelizeModels';

export const WORKFLOW_INSTANCE_FAILED_EVENT = 'workflow.instance.failed';

/**
 * Best-effort ERROR_TRIGGER substitute: emit a correlatable platform event after an instance
 * fails so any EVENT-start workflow bound to `workflow.instance.failed` (or a WAIT_EVENT with
 * the same name) can recover, notify, or open a Work Item. Must never throw into the fail path.
 */
export async function emitWorkflowInstanceFailedEvent(input: {
  workflowInstanceId: number;
  errorCode: string;
}): Promise<void> {
  try {
    const instance = await getWorkflowInstanceModel().findOne({
      where: { id: toId(input.workflowInstanceId) },
      attributes: ['id', 'workflowRevisionId'],
      raw: true,
    });
    if (!instance) return;
    const revision = await getWorkflowRevisionModel().findOne({
      where: { id: instance.workflowRevisionId },
      attributes: ['id', 'workflowDefinitionId'],
      raw: true,
    });
    const definition = revision
      ? await getWorkflowDefinitionModel().findOne({
          where: { id: revision.workflowDefinitionId },
          attributes: ['id', 'key'],
          raw: true,
        })
      : null;
    if (!revision || !definition) return;
    const definitionKey = definition.key;
    const payload: JsonValue = {
      instanceId: fromId(instance.id),
      revisionId: fromId(revision.id),
      definitionId: fromId(definition.id),
      definitionKey,
      errorCode: input.errorCode,
    };
    await ingestWorkflowEvent({
      eventName: WORKFLOW_INSTANCE_FAILED_EVENT,
      eventSourceIdentity: 'workflow-engine',
      payload,
      correlationValue: definitionKey,
      deduplicationKey: `instance-failed:${fromId(instance.id)}`,
      leaseOwnerId: `fail-emit:${fromId(instance.id)}`,
    });
  } catch (error) {
    logger.warn('WorkflowEventFailureNotify', 'Failed to emit workflow.instance.failed', {
      workflowInstanceId: input.workflowInstanceId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
