import { WorkflowDomainError } from './errors';
import type { WorkflowTransaction } from './workflowDbValues';
import { toId } from './workflowDbValues';
import { Op } from 'sequelize';
import { deleteRows, updateRows } from '../../db/controlPlaneTableModel';
import { getWorkItemEscalationModel, getWorkItemModel, getWorkItemTransitionModel, getWorkflowBranchTokenModel, getWorkflowDeadLetterModel, getWorkflowDefinitionModel, getWorkflowDesignerViewModel, getWorkflowExecutionAttemptModel, getWorkflowInstanceModel, getWorkflowJoinArrivalModel, getWorkflowNodeInstanceModel, getWorkflowRevisionModel, getWorkflowSimulationRunModel, getWorkflowTraceModel, getWorkflowValidationReportModel, getWorkflowWaitModel } from './workflowSequelizeModels';

/** SQL Server UNIQUE allows only one NULL in `base_workflow_waits.work_item_id` — update and delete waits one id at a time, never in bulk. */
async function deleteWorkflowWaitsForCascade(
  tx: WorkflowTransaction,
  instanceIdList: readonly string[],
  workItemIds: readonly string[],
): Promise<void> {
  const parentWaits = await getWorkflowWaitModel().findAll({
    where: { childInstanceId: { [Op.in]: [...instanceIdList] } },
    attributes: ['id'],
    raw: true,
    transaction: tx,
  });
  for (const { id } of parentWaits) {
    await updateRows(getWorkflowWaitModel(), { childInstanceId: null }, { id }, tx);
  }

  const waits = await getWorkflowWaitModel().findAll({
    where: {
      [Op.or]: [
        { workflowInstanceId: { [Op.in]: [...instanceIdList] } },
        ...(workItemIds.length > 0 ? [{ workItemId: { [Op.in]: [...workItemIds] } }] : []),
      ],
    },
    attributes: ['id'],
    raw: true,
    transaction: tx,
  });

  for (const { id } of waits) {
    await deleteRows(getWorkflowWaitModel(), { id }, tx);
  }
}

/**
 * FK-safe durable delete order for Workflow execution rows — aligned with
 * `scripts/cleanup-workflow-test-debris.ts` and `scripts/reset-all-workflows.ts`
 * (no ON DELETE CASCADE on Workflow tables).
 */
export async function deleteWorkflowInstancesCascade(
  tx: WorkflowTransaction,
  instanceIds: readonly string[],
): Promise<void> {
  if (instanceIds.length === 0) {
    return;
  }

  const instanceIdList = [...instanceIds];

  const nodeIds = (
    await getWorkflowNodeInstanceModel().findAll({
      where: { workflowInstanceId: { [Op.in]: instanceIdList } },
      attributes: ['id'],
      raw: true,
      transaction: tx,
    })
  ).map((row) => row.id);

  const workItemRows = await getWorkItemModel().findAll({
    where: {
      [Op.or]: [
        { workflowInstanceId: { [Op.in]: instanceIdList } },
        ...(nodeIds.length > 0 ? [{ nodeInstanceId: { [Op.in]: nodeIds } }] : []),
      ],
    },
    attributes: ['id'],
    raw: true,
    transaction: tx,
  });
  const workItemIds = workItemRows.map((row) => row.id);

  if (workItemIds.length > 0) {
    await deleteRows(getWorkItemEscalationModel(), { workItemId: { [Op.in]: workItemIds } }, tx);
    await deleteRows(getWorkItemTransitionModel(), { workItemId: { [Op.in]: workItemIds } }, tx);
  }

  await deleteWorkflowWaitsForCascade(tx, instanceIdList, workItemIds);

  if (workItemIds.length > 0) {
    await deleteRows(getWorkItemModel(), { id: { [Op.in]: workItemIds } }, tx);
  }
  await deleteRows(getWorkItemModel(), { workflowInstanceId: { [Op.in]: instanceIdList } }, tx);

  await deleteRows(getWorkflowDeadLetterModel(), { workflowInstanceId: { [Op.in]: instanceIdList } }, tx);
  if (nodeIds.length > 0) {
    await deleteRows(getWorkflowExecutionAttemptModel(), { nodeInstanceId: { [Op.in]: nodeIds } }, tx);
  }
  await deleteRows(getWorkflowExecutionAttemptModel(), { workflowInstanceId: { [Op.in]: instanceIdList } }, tx);
  await deleteRows(getWorkflowTraceModel(), { workflowInstanceId: { [Op.in]: instanceIdList } }, tx);
  await deleteRows(getWorkflowJoinArrivalModel(), { workflowInstanceId: { [Op.in]: instanceIdList } }, tx);
  await deleteRows(getWorkflowNodeInstanceModel(), { workflowInstanceId: { [Op.in]: instanceIdList } }, tx);
  await deleteRows(getWorkflowBranchTokenModel(), { workflowInstanceId: { [Op.in]: instanceIdList } }, tx);
  await deleteRows(getWorkflowInstanceModel(), { id: { [Op.in]: instanceIdList } }, tx);
}

/** Deletes every row owned by a workflow definition (instances, revisions, designer/simulation/validation artifacts). */
export async function deleteWorkflowDefinitionOwnedRows(
  tx: WorkflowTransaction,
  definitionId: number,
  expectedDefinitionStateVersion: number,
): Promise<void> {
  const definitionIdBig = toId(definitionId);

  const definition = await getWorkflowDefinitionModel().findOne({
    where: { id: definitionIdBig },
    raw: true,
    transaction: tx,
  });
  if (!definition) {
    throw new WorkflowDomainError('WF_EXEC_STALE_STATE_VERSION', 'WorkflowDefinition not found.', { workflowDefinitionId: definitionId });
  }
  if (definition.stateVersion !== expectedDefinitionStateVersion) {
    throw new WorkflowDomainError('WF_EXEC_STALE_STATE_VERSION', 'WorkflowDefinition stateVersion is stale.', {
      workflowDefinitionId: definitionId,
      expectedDefinitionStateVersion,
    });
  }
  if (definition.currentPublishedRevisionId !== null) {
    throw new WorkflowDomainError('WF_DEF_NOT_STARTABLE', 'Only unpublished workflows can be deleted.', { workflowDefinitionId: definitionId });
  }

  const revisionIds = (
    await getWorkflowRevisionModel().findAll({
      where: { workflowDefinitionId: definitionIdBig },
      attributes: ['id'],
      raw: true,
      transaction: tx,
    })
  ).map((row) => row.id);

  const instanceIds = revisionIds.length > 0
    ? (
      await getWorkflowInstanceModel().findAll({
        where: { workflowRevisionId: { [Op.in]: revisionIds } },
        attributes: ['id'],
        raw: true,
        transaction: tx,
      })
    ).map((row) => row.id)
    : [];

  await deleteWorkflowInstancesCascade(tx, instanceIds);

  const revisionScope = revisionIds.length > 0 ? [{ sourceRevisionId: { [Op.in]: revisionIds } }] : [];
  await deleteRows(
    getWorkflowSimulationRunModel(),
    { [Op.or]: [{ workflowDefinitionId: definitionIdBig }, ...revisionScope] },
    tx,
  );

  const revisionReportScope = revisionIds.length > 0 ? [{ revisionId: { [Op.in]: revisionIds } }] : [];
  await deleteRows(
    getWorkflowValidationReportModel(),
    { [Op.or]: [{ workflowDefinitionId: definitionIdBig }, ...revisionReportScope] },
    tx,
  );

  const revisionViewScope = revisionIds.length > 0 ? [{ workflowRevisionId: { [Op.in]: revisionIds } }] : [];
  await deleteRows(
    getWorkflowDesignerViewModel(),
    { [Op.or]: [{ workflowDefinitionId: definitionIdBig }, ...revisionViewScope] },
    tx,
  );

  await updateRows(
    getWorkflowDefinitionModel(),
    { createdFromDefinitionId: null, createdFromRevisionId: null },
    { createdFromDefinitionId: definitionIdBig },
    tx,
  );

  await updateRows(getWorkflowDefinitionModel(), { currentPublishedRevisionId: null }, { id: definitionIdBig }, tx);

  await deleteRows(getWorkflowRevisionModel(), { workflowDefinitionId: definitionIdBig }, tx);

  const deleted = await deleteRows(
    getWorkflowDefinitionModel(),
    { id: definitionIdBig, stateVersion: expectedDefinitionStateVersion },
    tx,
  );
  if (deleted.count === 0) {
    throw new WorkflowDomainError('WF_EXEC_STALE_STATE_VERSION', 'WorkflowDefinition stateVersion is stale.', {
      workflowDefinitionId: definitionId,
      expectedDefinitionStateVersion,
    });
  }
}
