import type { AgentMode, ToolResult } from '../../../shared/api/contracts/ai/agentTypes';
import type { AiCapabilityPackId } from '../../../shared/api/contracts/ai/capabilityPacks';
import { resolveToolNamesForCapabilityPackIds } from '../../../shared/api/contracts/ai/capabilityPacks';
import type { AiNativeToolGroup } from '../../../shared/api/contracts/ai/types';
import {
  isRawDataToolName,
  principalMayUseRawData,
  RAW_DATA_TOOL_REFUSAL,
  type RawDataPrincipal,
} from '../../../shared/api/contracts/ai/rawDataAccess';
import {
  isWorkspaceMemoryToolName,
  WORKSPACE_MEMORY_TOOL_REFUSAL,
} from '../../../shared/api/contracts/ai/workspaceMemoryAccess';
import {
  PRODUCT_AUDIENCE_TOOL_REFUSAL,
  stripStudioLinksDeep,
  type AssistantAudienceScope,
} from '../../../shared/api/contracts/ai/assistantAudience';
import { toolAllowedForAgent } from '../../../shared/api/contracts/ai/agentDefinition';
import { agentRegistry } from '../agents/agentRegistry';
import { activeNodeOffersTool } from '../../../server/services/node/activeNode';
import { builderAreaForTool, builderAreaRefusal } from '../../../server/services/settings/builderAreaGate';
import type { ToolExecutionContext } from '../agent/types';
import type { TurnExecutionProfile } from '../agent/turnExecutionProfile';
import { isLookupProfile } from '../agent/turnExecutionProfile';
import { DRAFT_GITHUB_ISSUE_TOOL_NAME } from './native/draftGithubIssue';
import { APPROVAL_REQUIRED_SUMMARY, isApprovedToolCall, type EndoApprovalAsk } from './native/endoApprovalBroker';
import { redactHttpRequestArgsForTrace } from './httpRequestTool';
import {
  decideUntrustedContentGate,
  isUntrustedOutputTool,
  noteUntrustedContent,
  untrustedContentSources,
} from '../agent/untrustedContent';

export type ToolParameterSchema = {
  type: 'object';
  properties: Record<string, { type: string; description?: string }>;
  required?: string[];
};

export type NativeToolDefinition = {
  name: string;
  description: string;
  group: AiNativeToolGroup;
  parameters: ToolParameterSchema;
  execute: (args: Record<string, unknown>, context: ToolExecutionContext) => Promise<ToolResult>;
  /**
   * #31 — asked before the call runs: what the user must approve, or null when it runs at once.
   * A call that needs approval stops the run until the user decides; `execute` then runs it as
   * an approved call (`isApprovedToolCall`).
   */
  approval?: (args: Record<string, unknown>, context: ToolExecutionContext) => Promise<EndoApprovalAsk | null>;
  /**
   * #31 (decision 18) — the call's arguments once the user edited its approval form (`ask.form`):
   * the tool decides where the form's values go in its own arguments.
   */
  applyApprovedArguments?: (args: Record<string, unknown>, approved: Record<string, unknown>) => Record<string, unknown>;
};

export type McpToolDefinition = {
  name: string;
  description: string;
  serverId: string;
  originalName: string;
  allowedTools?: string[];
  /** Marked by an administrator as reading only. Any other tool of an outside server asks first (#327 P4). */
  readOnly?: boolean;
  parameters: ToolParameterSchema;
  execute: (args: Record<string, unknown>, context: ToolExecutionContext) => Promise<ToolResult>;
};

type RegisteredNativeTool = NativeToolDefinition & {
  source: 'native';
};

export type RegisteredMcpTool = McpToolDefinition & {
  source: 'mcp';
};

type RegisteredTool = RegisteredNativeTool | RegisteredMcpTool;

type ListToolDefinitionsOptions = {
  /** When set, native tools are limited to this session's enabled built-in packs (TOK-14). */
  activePackIds?: readonly AiCapabilityPackId[];
  /**
   * #31 decisions 14 and 22 — the run's user. When given (null for an unknown user), raw data
   * tools and the shared workspace memory are listed only for ADMIN / DEVELOPER. Left out, the
   * list is not filtered by role.
   */
  principal?: RawDataPrincipal | null;
};

const ASK_ALLOWED_GROUPS = new Set<AiNativeToolGroup>([
  'standards',
  'search',
  'read',
  'context',
  'openapi',
  // p-98 — deliberately NOT including 'delegate' here. A delegated subagent's own registry is
  // also built with mode: 'ask' (see delegateResearch.ts), and THIS constant — not the
  // caller-supplied allowedGroups — is what governs tool visibility in ask mode. Keeping
  // 'delegate' out of it is what structurally prevents a subagent from delegating again; it also
  // means top-level Ask mode doesn't get delegate_research (Agent mode only) — a deliberate
  // trade-off, not an oversight.
]);

const ASK_ALLOWED_EDGE_TOOLS = new Set(['list_server_functions', 'get_server_function', 'test_server_function']);

const ASK_ALLOWED_GIT_TOOLS = new Set(['git_status', 'git_diff', 'git_log', 'git_show', 'git_blame']);

/**
 * Plan mode — read-only code tools for writing the plan (plans are GitHub issues). Named, not by
 * group: the 'search' group also holds web and HTTP tools, which Plan mode does not get.
 */
const PLAN_CODE_READ_TOOL_NAMES = new Set([
  'read_file',
  'list_dir',
  'glob_files',
  'search_codebase',
  'get_feature_graph',
]);

const ASK_BLOCKED_TOOL_NAMES = new Set([
  'run_tests',
  // It only checks file drafts, and Ask mode has none. run_operation is allowed: the operation
  // executor runs read operations only when the caller is in Ask mode (`readOnly`).
  'run_command',
  'git_commit',
  'git_checkout',
  'git_branch',
  'draft_file_patch',
  'draft_server_function',
  'draft_component_layout',
  'draft_dashboard_widget',
  'prune_tool_observations',
  // #31 decision 22 — Ask mode cannot write, not even the user's own memory (it is still read).
  'remember_for_me',
  'forget_for_me',
]);

export class ToolRegistry {
  private tools = new Map<string, RegisteredTool>();

  constructor(
    private readonly config: {
      mode: AgentMode;
      allowedGroups: AiNativeToolGroup[];
      executionProfile?: TurnExecutionProfile;
      /**
       * #31 decision 26 — the run's audience. Product audience: only the product tool table
       * (`PRODUCT_AUDIENCE_TOOL_NAMES`), whatever the role; results lose their Studio links.
       */
      audience?: AssistantAudienceScope;
    },
  ) {}

  /** A tool this node leaves out (issue #316) is never registered. */
  register(tool: NativeToolDefinition): void {
    if (!activeNodeOffersTool(tool.name)) return;
    this.tools.set(tool.name, { ...tool, source: 'native' });
  }

  registerMcp(tool: McpToolDefinition): void {
    this.tools.set(tool.name, { ...tool, source: 'mcp' });
  }

  /** Takes tools out of this run, whatever registered them. */
  withdraw(names: readonly string[]): void {
    names.forEach((name) => this.tools.delete(name));
  }

  /** V5 Phase P11 § V5-23 — lets a caller (e.g. `AgentOrchestrator`) classify trust/capability by provenance, not just tool name. */
  getToolSource(name: string): 'native' | 'mcp' | undefined {
    return this.tools.get(name)?.source;
  }

  listDefinitions(
    options?: ListToolDefinitionsOptions,
  ): Array<Pick<RegisteredTool, 'name' | 'description' | 'parameters'>> {
    const packToolNames = options?.activePackIds?.length
      ? resolveToolNamesForCapabilityPackIds(options.activePackIds)
      : null;

    return [...this.tools.values()]
      .filter((tool) => this.isToolAllowed(tool))
      .filter((tool) => this.isToolAllowedForAgent(tool))
      .filter((tool) => (
        options?.principal === undefined
        || tool.source !== 'native'
        || !(isRawDataToolName(tool.name) || isWorkspaceMemoryToolName(tool.name))
        || principalMayUseRawData(options.principal)
      ))
      .filter((tool) => {
        if (!packToolNames) return true;
        if (tool.source === 'mcp') return true;
        return packToolNames.has(tool.name);
      })
      .map(({ name, description, parameters }) => ({ name, description, parameters }));
  }

  /** The audience and the run's agent (#242) both allow the tool. */
  private isToolAllowedForAgent(tool: RegisteredTool): boolean {
    return toolAllowedForAgent(agentRegistry.forAudience(this.config.audience), this.config.audience, tool.name, tool.source);
  }

  isToolAllowed(tool: RegisteredTool): boolean {
    // Settings → Studio tools: tools of a closed builder area are not offered.
    if (tool.source === 'native' && builderAreaRefusal(builderAreaForTool(tool.name))) return false;
    if (this.config.mode === 'ask') {
      if (tool.source === 'mcp') return false;
      if (ASK_BLOCKED_TOOL_NAMES.has(tool.name) || tool.name.startsWith('draft_')) return false;
      if (tool.group === 'edge') return ASK_ALLOWED_EDGE_TOOLS.has(tool.name);
      if (tool.group === 'git') return ASK_ALLOWED_GIT_TOOLS.has(tool.name);
      return ASK_ALLOWED_GROUPS.has(tool.group);
    }

    if (this.config.mode === 'plan' && tool.source === 'mcp') {
      return false;
    }

    if (tool.name === DRAFT_GITHUB_ISSUE_TOOL_NAME && this.config.mode !== 'plan') {
      return false;
    }

    if (tool.source === 'mcp') {
      if (tool.allowedTools && tool.allowedTools.length > 0) {
        return tool.allowedTools.includes(tool.originalName);
      }
      return true;
    }

    if (this.config.mode === 'agent' && tool.group === 'draft') {
      const profile = this.config.executionProfile ?? 'agent_implement';
      if (isLookupProfile(profile)) {
        return false;
      }
      return true;
    }

    if (this.config.mode === 'plan') {
      // Plans are GitHub issues (AGENTS.md rule 16): read the code, draft the issue, nothing else.
      if (tool.group === 'standards' || tool.group === 'context') {
        return true;
      }
      return PLAN_CODE_READ_TOOL_NAMES.has(tool.name) || tool.name === DRAFT_GITHUB_ISSUE_TOOL_NAME;
    }

    if (tool.group === 'context' && (this.config.mode === 'agent' || this.config.mode === 'plan')) {
      return true;
    }

    return this.config.allowedGroups.includes(tool.group);
  }

  /**
   * #31 — before a tool call runs: what the user must approve first, or null. A write after
   * untrusted content asks (decision 21); a tool can ask for itself (risky commands, operations
   * that change data). Unknown and refused tools ask nothing: `execute` refuses them.
   */
  async approvalFor(
    name: string,
    args: Record<string, unknown>,
    context: Omit<ToolExecutionContext, 'mode' | 'allowedGroups'>,
  ): Promise<EndoApprovalAsk | null> {
    const tool = this.tools.get(name);
    if (!tool || !this.isToolAllowed(tool)) return null;
    if (!this.isToolAllowedForAgent(tool)) return null;
    const gate = decideUntrustedContentGate({
      toolName: name,
      source: tool.source,
      mode: this.config.mode,
      untrustedSources: untrustedContentSources(),
    });
    if (gate === 'outbound_closed') return null;
    if (gate === 'needs_approval' || (tool.source === 'mcp' && !tool.readOnly)) {
      return { kind: 'tool', subject: name, detail: JSON.stringify(redactHttpRequestArgsForTrace(args), null, 2) };
    }
    if (tool.source !== 'native' || !tool.approval) return null;
    return tool.approval(args, {
      ...context,
      mode: this.config.mode,
      allowedGroups: this.config.allowedGroups,
      ...(this.config.audience ? { audience: this.config.audience } : {}),
    });
  }

  /** #31 (decision 18) — a call's arguments with the values the user approved on its form. */
  withApprovedArguments(name: string, args: Record<string, unknown>, approved: Record<string, unknown>): Record<string, unknown> {
    const tool = this.tools.get(name);
    if (!tool || tool.source !== 'native' || !tool.applyApprovedArguments) return args;
    return tool.applyApprovedArguments(args, approved);
  }

  async execute(
    name: string,
    args: Record<string, unknown>,
    context: Omit<ToolExecutionContext, 'mode' | 'allowedGroups'>,
  ): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return { ok: false, summary: `Unknown tool "${name}".`, error: 'tool_not_found' };
    }

    const areaRefusal = tool.source === 'native' ? builderAreaRefusal(builderAreaForTool(name)) : null;
    if (areaRefusal) {
      return { ok: false, summary: areaRefusal, error: 'builder_area_off' };
    }

    if (!this.isToolAllowed(tool)) {
      return {
        ok: false,
        summary: `Tool "${name}" is not allowed in ${this.config.mode} mode.`,
        error: 'tool_not_permitted',
      };
    }

    // #31 decision 26 — in a product portal only the product tools run, even for ADMIN / DEVELOPER.
    if (!this.isToolAllowedForAgent(tool)) {
      return { ok: false, summary: PRODUCT_AUDIENCE_TOOL_REFUSAL, error: 'studio_only' };
    }

    // #31 decision 14 — raw SQL and direct table reads are for ADMIN / DEVELOPER only; a call
    // without a known user is refused too.
    if (tool.source === 'native' && isRawDataToolName(name) && !principalMayUseRawData(context.docAccessPrincipal)) {
      return { ok: false, summary: RAW_DATA_TOOL_REFUSAL, error: 'developer_only' };
    }
    // #31 decision 22 — the shared workspace memory is for developers; users have their own.
    if (tool.source === 'native' && isWorkspaceMemoryToolName(name) && !principalMayUseRawData(context.docAccessPrincipal)) {
      return { ok: false, summary: WORKSPACE_MEMORY_TOOL_REFUSAL, error: 'developer_only' };
    }

    // #31 (decision 21) — after untrusted content, outbound requests close and unasked writes ask.
    const untrustedSources = untrustedContentSources();
    const gate = decideUntrustedContentGate({ toolName: name, source: tool.source, mode: this.config.mode, untrustedSources });
    if (gate === 'outbound_closed') {
      return {
        ok: false,
        error: 'outbound_closed_untrusted',
        summary: `Outbound requests are closed for the rest of this chat because it read content from outside this app (${untrustedSources.join(', ')}). Continue with what you already have; a new chat can search or fetch again.`,
      };
    }
    if ((gate === 'needs_approval' || (tool.source === 'mcp' && !tool.readOnly)) && !isApprovedToolCall()) {
      return { ok: false, error: 'approval_required', summary: APPROVAL_REQUIRED_SUMMARY };
    }

    let result: ToolResult;
    try {
      result = await tool.execute(args, {
        ...context,
        mode: this.config.mode,
        allowedGroups: this.config.allowedGroups,
        ...(this.config.audience ? { audience: this.config.audience } : {}),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = { ok: false, summary: `Tool "${name}" failed.`, error: message };
    }
    // #31 decision 26 — neither the model nor the chat gets a Studio link in a product portal.
    result = stripStudioLinksDeep(result, this.config.audience);
    if (isUntrustedOutputTool(name, tool.source)) {
      noteUntrustedContent(name);
      return { ...result, untrusted: true };
    }
    return result;
  }
}

export const createPhase1ToolRegistry = (
  mode: AgentMode,
  allowedGroups: AiNativeToolGroup[],
  executionProfile?: TurnExecutionProfile,
  audience?: AssistantAudienceScope,
): ToolRegistry => {
  const registry = new ToolRegistry({ mode, allowedGroups, executionProfile, ...(audience ? { audience } : {}) });
  return registry;
};
