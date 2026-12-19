import type { Sequelize } from 'sequelize';
import { closeControlPlaneSequelize, getControlPlaneSequelize } from '../db/controlPlaneSequelize';
import {
  createWorkflowDefinition,
  type CreateWorkflowDefinitionInput,
} from '../domain/workflow/workflowDefinitionRepository';

/**
 * Real-DB workflow tests are opt-in: they run only with `APPENDO_WORKFLOW_DB_TESTS=1`, against the
 * control-plane database of the settings file in `APPENDO_SETTINGS_PATH`. Point that at a
 * throwaway database whose schema is already pushed — the tests write workflow rows and leave them.
 */
export async function isDatabaseReachable(): Promise<boolean> {
  if (process.env.APPENDO_WORKFLOW_DB_TESTS !== '1') return false;
  try {
    await getControlPlaneSequelize().authenticate();
    return true;
  } catch {
    return false;
  }
}

/** Minimal workflow definition fixture for real-DB workflow tests. */
function createTestWorkflowDefinitionInput(
  input: Pick<CreateWorkflowDefinitionInput, 'key' | 'draftDefinitionJson'>,
): CreateWorkflowDefinitionInput {
  return {
    scopeKey: 'global',
    creationMode: 'NEW',
    ...input,
  };
}

export async function createTestWorkflowDefinition(
  input: Pick<CreateWorkflowDefinitionInput, 'key' | 'draftDefinitionJson'>,
) {
  return createWorkflowDefinition(createTestWorkflowDefinitionInput(input));
}

/**
 * Minimal real-DB bootstrap for Workflow storage-invariant tests: opens the control-plane
 * Sequelize connection only, with no settings-cache bootstrap.
 */
export async function bootstrapWorkflowE2eEnvironment(): Promise<{ pool: Sequelize }> {
  const pool = getControlPlaneSequelize();
  await pool.authenticate();
  return { pool };
}

export async function shutdownWorkflowE2eEnvironment(_pool: Sequelize): Promise<void> {
  await closeControlPlaneSequelize();
}
