import { getOperatorPageEditLocksTool } from '../../../../../core/ai/tools/native/getOperatorPageEditLocks';
import { getProjectStandardsTool } from '../../../../../core/ai/tools/native/getProjectStandards';
import { getBaseComponentGuideTool } from '../../../../../core/ai/tools/native/getBaseComponentGuide';
import { getSandboxReferenceTool } from '../../../../../core/ai/tools/native/getSandboxReference';
import { runTestsTool } from '../../../../../core/ai/tools/native/runTests';
import { runCommandTool, verifyTypecheckTool } from '../../../../../core/ai/tools/native/endoVerifyTools';
import type { BuiltinCapabilityPackRegistrar } from './types';

/** appendo-standards — get_project_standards · get_base_component_guide · get_sandbox_reference · get_operator_page_edit_locks · run_tests (VC-4.1). */
export const registerStandardsPackTools: BuiltinCapabilityPackRegistrar = (registry) => {
  registry.register(getProjectStandardsTool);
  registry.register(getBaseComponentGuideTool);
  registry.register(getSandboxReferenceTool);
  registry.register(getOperatorPageEditLocksTool);
  registry.register(runTestsTool);
  // #201 — verify loop on drafts in the worktree sandbox.
  registry.register(verifyTypecheckTool);
  registry.register(runCommandTool);
};
