/**
 * E2E Engineering Pipeline WF-4 — generic full-stack prompts fail closed; vertical slice remains available.
 */
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { keepFileUnchanged } from '../../../../test-support/keepFileUnchanged';
import { designerStoragePaths } from '../../../domain/component-designer/storage';
import { platformRegistryDirs, PLATFORM_REGISTRY_INDEX_PATH } from '../../../../core/platform-registry/platformRegistryPaths';
import { engineeringPipelineService } from '../../endo/engineeringPipeline.service';
import { semanticPlanApprovalService } from '../../endo/semanticPlanApproval.service';
import { closeSharedCheckpointDb } from '../../../../shared/lib/endo/changeGraphCheckpointSqliteBacking';
import {
  assertEngineeringPipelineGraderSummary,
  GE_SF_UI_001_PROMPT,
  runEngineeringPipelineBlockedScaffold,
  runEngineeringPipelineE2E,
  serverFunctionsPageContext,
  serverFunctionsScope,
  sumTwoNumbersPageContext,
  usersPageContext,
  usersScope,
} from './e2eEngineeringPipeline.helpers';


// The pipeline publishes the sum-two-numbers UI live (the V3 live flags default on). Put back the
// tracked workspace files it rewrites, and remove the page module it adds.
keepFileUnchanged(designerStoragePaths.index);
keepFileUnchanged(path.join(designerStoragePaths.root, 'publish', 'index.json'));
keepFileUnchanged(PLATFORM_REGISTRY_INDEX_PATH);
keepFileUnchanged(path.join(platformRegistryDirs.pageModules, 'ui-for-sum-two-numbers.json'));

describe('E2E Engineering Pipeline WF-4 full-stack sequential', () => {
  beforeEach(() => {
    engineeringPipelineService.resetForTests();
    semanticPlanApprovalService.resetForTests();
  });

  afterEach(() => {
    closeSharedCheckpointDb();
  });

  it('blocks generic backend/UI prompts but keeps exact server-function UI slice green', () => {
    const backend = runEngineeringPipelineBlockedScaffold({
      applicationScope: serverFunctionsScope(),
      pageContext: serverFunctionsPageContext(),
      userPrompt: 'Add items API backend server function',
    });
    expect(backend.plan.authority).toBe('SCAFFOLD');

    engineeringPipelineService.resetForTests();
    semanticPlanApprovalService.resetForTests();

    const frontend = runEngineeringPipelineBlockedScaffold({
      applicationScope: usersScope(),
      pageContext: usersPageContext(),
      userPrompt: 'Build Items CRUD UI bound to the API',
    });
    expect(frontend.plan.authority).toBe('SCAFFOLD');

    engineeringPipelineService.resetForTests();
    semanticPlanApprovalService.resetForTests();

    const verticalSlice = runEngineeringPipelineE2E({
      applicationScope: serverFunctionsScope(),
      pageContext: sumTwoNumbersPageContext(),
      userPrompt: GE_SF_UI_001_PROMPT,
    });
    assertEngineeringPipelineGraderSummary(verticalSlice.executed);
  });
});
