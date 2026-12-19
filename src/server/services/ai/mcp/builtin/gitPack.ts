import { GIT_READ_TOOLS } from '../../../../../core/ai/tools/native/git/gitTools';
import { GIT_WRITE_TOOLS } from '../../../../../core/ai/tools/native/git/gitWriteTools';
import { draftGithubIssueTool } from '../../../../../core/ai/tools/native/draftGithubIssue';
import type { BuiltinCapabilityPackRegistrar } from './types';

/** appendo-git — read + write git tools and the Plan mode issue draft (writes require confirm on apply). */
export const registerGitPackTools: BuiltinCapabilityPackRegistrar = (registry) => {
  GIT_READ_TOOLS.forEach((tool) => registry.register(tool));
  GIT_WRITE_TOOLS.forEach((tool) => registry.register(tool));
  registry.register(draftGithubIssueTool);
};
