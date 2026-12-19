import { createHash } from 'crypto';
import type { AgentMode, ChangeSet, ProposalViolation } from '../../../shared/api/contracts/ai/agentTypes';
import type { AiAgentSettings } from '../../../shared/api/contracts/ai/types';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../shared/api/contracts/ai/constants';
import type { AiPageContext } from '../../../shared/api/contracts/ai/pageContext';
import { isAllowlistedPath } from '../tools/pathAllowlist';
import { checkPlanIssue } from '../../../shared/lib/endo/planIssue';
import { validateChangeSetsAgainstStandards } from './standardsProposalValidator';
import { computeLineDiffStats } from './lineDiffStats';
import { collectStructuralLayoutErrors } from '../../../domain/component-designer/validation';
import type { DesignerDocument } from '../../../domain/component-designer/types';
import { validatePackageVersionBumps } from './packageVersionBump';
import { resolveEndoWriteTarget } from '../tools/endoWriteScope';
import { checkEndoGitOperation } from '../tools/native/git/endoGitGuard';
import {
  normalizeSandboxSource,
  sandboxSourceUsesUnsupportedModulePattern,
} from '../../../shared/server-functions/sandboxSourceNormalize';

const SECRET_PATTERNS: RegExp[] = [
  /(?:api[_-]?key|secret|token|password|authorization)\s*[:=]\s*['"]?[A-Za-z0-9_\-./+=]{8,}/i,
  /sk-[A-Za-z0-9]{16,}/,
  /Bearer\s+[A-Za-z0-9._\-+/=]{20,}/i,
];

export type ProposalValidationOptions = {
  mode?: AgentMode;
  agentSettings?: AiAgentSettings;
  userIntentPaths?: string[];
  pageContext?: AiPageContext;
};

type ProposalValidationResult = {
  ok: boolean;
  violations: ProposalViolation[];
};

const extractSearchableText = (changeSet: ChangeSet): string => {
  switch (changeSet.kind) {
    case 'file_patch':
      return changeSet.content;
    case 'component_layout_patch':
      return JSON.stringify(changeSet.patch ?? {});
    case 'function_source_patch':
      return JSON.stringify(changeSet.patch ?? {});
    case 'settings_block_patch':
      return JSON.stringify(changeSet.patch ?? {});
    case 'github_issue':
      return `${changeSet.issueTitle}\n${changeSet.body}`;
    case 'git_operation':
      return JSON.stringify({
        operation: changeSet.operation,
        message: changeSet.message,
        target: changeSet.target,
        branchName: changeSet.branchName,
      });
    default:
      return '';
  }
};

const extractPath = (changeSet: ChangeSet): string | undefined => {
  if (changeSet.kind === 'file_patch') return changeSet.path;
  if (changeSet.kind === 'component_layout_patch') return `component-designer:${changeSet.layoutId}`;
  if (changeSet.kind === 'function_source_patch') return `edge-function:${changeSet.functionId}`;
  if (changeSet.kind === 'settings_block_patch') return `settings:${changeSet.blockKey}`;
  if (changeSet.kind === 'git_operation') return `git:${changeSet.operation}`;
  if (changeSet.kind === 'github_issue') {
    return changeSet.issueNumber !== undefined ? `github-issue:${changeSet.issueNumber}` : 'github-issue:new';
  }
  return undefined;
};

const readLayoutDocument = (patch: unknown): DesignerDocument | null => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
  const document = (patch as Record<string, unknown>).document;
  if (!document || typeof document !== 'object' || Array.isArray(document)) return null;
  const nodes = (document as Record<string, unknown>).nodes;
  return nodes && typeof nodes === 'object' ? document as DesignerDocument : null;
};

/**
 * A proposed layout must be one the Designer accepts and must hold controls: the agent
 * reported a "form wired to the API" that was an empty root (MQA-5 WF-4), and a button under
 * a container the Designer rejects (WF-3).
 */
const validateLayoutDocument = (
  changeSet: Extract<ChangeSet, { kind: 'component_layout_patch' }>,
): ProposalViolation[] => {
  const document = readLayoutDocument(changeSet.patch);
  if (!document) return [];
  if (Object.keys(document.nodes).length <= 1) {
    return [{
      id: `layout-empty-${changeSet.id}`,
      severity: 'error',
      message: `Component layout "${changeSet.layoutId}" has no controls. Add the requested controls (or start from a templateId) before proposing it.`,
      changeSetId: changeSet.id,
      ruleId: 'component-designer.layout-not-empty',
    }];
  }
  return collectStructuralLayoutErrors(document).map((message, index) => ({
    id: `layout-invalid-${changeSet.id}-${index}`,
    severity: 'error' as const,
    message: `Component layout "${changeSet.layoutId}": ${message}`,
    changeSetId: changeSet.id,
    ruleId: 'component-designer.valid-parent-child',
  }));
};

export const validateProposal = (
  changeSets: ChangeSet[],
  options: ProposalValidationOptions = {},
): ProposalValidationResult => {
  const violations: ProposalViolation[] = [];
  const maxFiles = options.agentSettings?.vibeMaxFilesPerProposal ?? DEFAULT_AI_AGENT_SETTINGS.vibeMaxFilesPerProposal ?? 12;
  const maxLines = options.agentSettings?.vibeMaxLinesPerProposal ?? DEFAULT_AI_AGENT_SETTINGS.vibeMaxLinesPerProposal ?? 1500;
  const userIntentPaths = new Set(options.userIntentPaths ?? []);

  if (changeSets.length === 0) {
    violations.push({
      id: 'empty-proposal',
      severity: 'error',
      message: 'Proposal contains no change sets.',
    });
    return { ok: false, violations };
  }

  if (changeSets.length > maxFiles) {
    violations.push({
      id: 'surface-max-files',
      severity: 'error',
      message: `Proposal touches ${changeSets.length} files/components; limit is ${maxFiles}.`,
    });
  }

  let totalLines = 0;

  changeSets.forEach((changeSet) => {
    const path = extractPath(changeSet);

    // Plans are GitHub issues (AGENTS.md rule 16): Plan mode proposes issues only, and only Plan mode does.
    if (options.mode === 'plan' && changeSet.kind !== 'github_issue') {
      violations.push({
        id: `plan-scope-${changeSet.id}`,
        severity: 'error',
        message: `Plan mode only drafts GitHub issues (got ${changeSet.kind}).`,
        changeSetId: changeSet.id,
      });
      return;
    }
    if (changeSet.kind === 'github_issue') {
      if (options.mode !== 'plan') {
        violations.push({
          id: `issue-scope-${changeSet.id}`,
          severity: 'error',
          message: 'GitHub issues are drafted in Plan mode only.',
          changeSetId: changeSet.id,
        });
        return;
      }
      const issueCheck = checkPlanIssue({
        issueNumber: changeSet.issueNumber,
        title: changeSet.issueTitle,
        body: changeSet.body,
        labels: changeSet.labels,
        parentIssueNumber: changeSet.parentIssueNumber,
      });
      if (issueCheck.ok === false) {
        violations.push({
          id: `issue-${changeSet.id}`,
          severity: 'error',
          message: issueCheck.error,
          changeSetId: changeSet.id,
        });
      }
      totalLines += 1;
      return;
    }

    if (changeSet.kind === 'file_patch') {
      if (!isAllowlistedPath(changeSet.path)) {
        violations.push({
          id: `path-${changeSet.id}`,
          severity: 'error',
          message: `Path "${changeSet.path}" is outside the agent allowlist.`,
          changeSetId: changeSet.id,
        });
      } else {
        // #201 hard rule — the platform core is never writable.
        const writeTarget = resolveEndoWriteTarget(changeSet.path);
        if (writeTarget.ok === false) {
          violations.push({
            id: `core-write-${changeSet.id}`,
            severity: 'error',
            message: writeTarget.error,
            changeSetId: changeSet.id,
            ruleId: 'endo.platform-core-read-only',
          });
        }
      }

      // #201 — count only the lines the edit really adds/removes, not the whole file.
      const lineCount = changeSet.content.split(/\r?\n/).length;
      const diff = computeLineDiffStats(changeSet.beforeContent, changeSet.content);
      totalLines += diff.changed;

      if (changeSet.beforeContent !== undefined && lineCount > 20) {
        const beforeLineCount = Math.max(changeSet.beforeContent.split(/\r?\n/).length, 1);
        if (diff.removed / beforeLineCount > 0.8) {
          violations.push({
            id: `rewrite-${changeSet.id}`,
            severity: 'warning',
            message: `Large rewrite detected for ${changeSet.path} (>80% lines changed). Confirm explicitly if intended.`,
            changeSetId: changeSet.id,
          });
        }
      }
    } else if (changeSet.kind === 'component_layout_patch') {
      totalLines += Math.max(1, Math.ceil(JSON.stringify(changeSet.patch ?? {}).length / 80));
      violations.push(...validateLayoutDocument(changeSet));
    } else if (changeSet.kind === 'function_source_patch') {
      totalLines += Math.max(1, Math.ceil(JSON.stringify(changeSet.patch ?? {}).length / 80));
      const patch = changeSet.patch && typeof changeSet.patch === 'object' && !Array.isArray(changeSet.patch)
        ? changeSet.patch as Record<string, unknown>
        : {};
      const source = typeof patch.source === 'string' ? patch.source : '';
      const normalizedSource = normalizeSandboxSource(source);
      if (sandboxSourceUsesUnsupportedModulePattern(normalizedSource)) {
        violations.push({
          id: `function-sandbox-pattern-${changeSet.id}`,
          severity: 'error',
          message: 'Server function source must use the AppEndO sandbox pattern (global req/res + async function handler) — not export default or module.exports.',
          changeSetId: changeSet.id,
          ruleId: 'server-functions.sandbox-source',
        });
      }
      const openFunctionId = options.pageContext?.functionId?.trim();
      const patchOperation = typeof patch.operation === 'string' ? patch.operation.trim() : undefined;
      const baseFunctionId = typeof patch.baseFunctionId === 'string' ? patch.baseFunctionId.trim() : undefined;
      const claimsOpenFunctionUpdate = patchOperation === 'update' || baseFunctionId === openFunctionId;
      if (
        openFunctionId
        && changeSet.functionId !== openFunctionId
        && claimsOpenFunctionUpdate
      ) {
        violations.push({
          id: `function-identity-mismatch-${changeSet.id}`,
          severity: 'error',
          message: `Open function is "${openFunctionId}" but proposal targets "${changeSet.functionId}". Use operation "update" with functionId "${openFunctionId}".`,
          changeSetId: changeSet.id,
          ruleId: 'ai.vibe.server-function-identity',
        });
      }
    } else if (changeSet.kind === 'git_operation') {
      totalLines += 1;
      // #201 hard rule — git operations must not touch platform core files.
      const gitCheck = checkEndoGitOperation(changeSet);
      if (gitCheck.ok === false) {
        violations.push({
          id: `core-git-${changeSet.id}`,
          severity: 'error',
          message: gitCheck.error,
          changeSetId: changeSet.id,
          ruleId: 'endo.platform-core-read-only',
        });
      }
      if (changeSet.operation === 'checkout' && changeSet.target) {
        const target = changeSet.target.toLowerCase();
        if (target === 'main' || target === 'master') {
          violations.push({
            id: `git-protected-${changeSet.id}`,
            severity: 'warning',
            message: `Checkout to protected branch "${changeSet.target}" — confirm explicitly if intended.`,
            changeSetId: changeSet.id,
          });
        }
      }
      if (changeSet.operation === 'branch' && changeSet.branchName) {
        const branch = changeSet.branchName.toLowerCase();
        if (branch === 'main' || branch === 'master') {
          violations.push({
            id: `git-protected-branch-${changeSet.id}`,
            severity: 'warning',
            message: `Creating branch named "${changeSet.branchName}" may be unintended — confirm explicitly.`,
            changeSetId: changeSet.id,
          });
        }
      }
      if (changeSet.operation === 'commit' && !changeSet.message?.trim()) {
        violations.push({
          id: `git-commit-message-${changeSet.id}`,
          severity: 'error',
          message: 'Git commit requires a non-empty message.',
          changeSetId: changeSet.id,
        });
      }
    } else {
      totalLines += Math.max(1, Math.ceil(extractSearchableText(changeSet).length / 80));
    }

    const searchable = extractSearchableText(changeSet);
    SECRET_PATTERNS.forEach((pattern, index) => {
      if (pattern.test(searchable)) {
        violations.push({
          id: `secret-${changeSet.id}-${index}`,
          severity: 'error',
          message: `Possible secret/credential pattern detected in "${changeSet.title}".`,
          changeSetId: changeSet.id,
        });
      }
    });

    if (path && userIntentPaths.size > 0 && changeSet.kind === 'file_patch') {
      const matchesIntent = [...userIntentPaths].some((intentPath) => (
        changeSet.path.includes(intentPath) || intentPath.includes(changeSet.path)
      ));
      if (!matchesIntent) {
        violations.push({
          id: `unrelated-${changeSet.id}`,
          severity: 'warning',
          message: `File "${changeSet.path}" was not mentioned in the plan surface estimate.`,
          changeSetId: changeSet.id,
        });
      }
    }
  });

  if (totalLines > maxLines) {
    violations.push({
      id: 'surface-max-lines',
      severity: 'error',
      message: `Changed lines (${totalLines}) exceed limit of ${maxLines}.`,
    });
  }

  if (options.mode !== 'plan') {
    violations.push(...validateChangeSetsAgainstStandards(changeSets));
    violations.push(...validatePackageVersionBumps(changeSets));
  }

  const hasErrors = violations.some((violation) => violation.severity === 'error');
  return { ok: !hasErrors, violations };
};

const hashChangeSetContent = (changeSet: ChangeSet): string => (
  createHash('sha256').update(JSON.stringify(changeSet)).digest('hex').slice(0, 16)
);
