import { parsePivotSpec } from '../../../../shared/api/contracts/data-api';
import type { NativeToolDefinition } from '../ToolRegistry';
import type { ToolExecutionContext } from '../../agent/types';
import { SETTINGS_PATH } from '../../../../server/config/settingsFile';
import {
  assertDashboardPageAccess,
  executeDashboardDomainPivot,
  loadDashboardPage,
} from '../../../../server/services/dashboard-canvas/dashboardCanvas.service';
import { assertPivotSpecInDomain } from '../../../../shared/lib/dashboardCanvas';
import {
  findTableRows,
  INCLUDE_ROWS_FOR_MODEL_ARG,
  INCLUDE_ROWS_FOR_MODEL_PARAMETER,
  parseIncludeRowsForModel,
  pivotResultToRows,
  splitRowsForChat,
} from '../../../../server/services/ai/privacy/dataResultForChat';

const QUERY_DASHBOARD_DOMAIN_TOOL_NAME = 'query_dashboard_domain';

const executeQueryDashboardDomain = async (args: Record<string, unknown>, context?: ToolExecutionContext) => {
  const pageId = typeof args.pageId === 'string' ? args.pageId.trim() : '';
  const domainEntryId = typeof args.domainEntryId === 'string' ? args.domainEntryId.trim() : '';
  if (!pageId || !domainEntryId) {
    return { ok: false as const, summary: 'pageId and domainEntryId are required.', error: 'missing_args' };
  }
  // Runs as the chat user, like the page's own pivot route: page access, then the user's row scope.
  const principal = context?.docAccessPrincipal;
  const userId = principal?.userId ?? context?.actorUserId ?? null;
  const isAdmin = principal?.isAdmin === true;
  if (!userId && !isAdmin) {
    return { ok: false as const, summary: 'Dashboard queries run only for a signed-in user.', error: 'no_identity' };
  }
  try {
    if (!isAdmin) {
      await assertDashboardPageAccess({
        pageId,
        userId,
        email: principal?.email ?? null,
        roles: principal?.roles ?? [],
        isAdmin,
      });
    }
    const { config } = loadDashboardPage(pageId);
    const spec = parsePivotSpec(args.spec);
    assertPivotSpecInDomain(config, domainEntryId, spec);
    const result = await executeDashboardDomainPivot({
      pageId,
      domainEntryId,
      spec,
      policyContextKey: `mcp:query_dashboard_domain:${userId ?? 'admin'}`,
      settingsPath: SETTINGS_PATH,
      actorUserId: userId,
      principal: { userId, email: principal?.email ?? null, roles: principal?.roles ?? [], isAdmin },
    });
    // #31 decision 17 — the pivot goes to the chat as a table; the model gets a summary unless it asked.
    const rows = pivotResultToRows(result) ?? findTableRows(result);
    if (!rows) {
      return {
        ok: true as const,
        summary: `Queried dashboard domain "${domainEntryId}" on page ${pageId}.`,
        data: result,
      };
    }
    const { forModel, uiAttachment } = splitRowsForChat(rows, {
      truncated: false,
      includeRowsForModel: parseIncludeRowsForModel(args[INCLUDE_ROWS_FOR_MODEL_ARG]),
    });
    return {
      ok: true as const,
      summary: `Queried dashboard domain "${domainEntryId}" on page ${pageId} (${rows.length} row(s)).`,
      data: { pageId, domainEntryId, ...forModel },
      uiAttachment,
    };
  } catch (error) {
    return {
      ok: false as const,
      summary: error instanceof Error ? error.message : 'Dashboard domain query failed.',
      error: 'query_failed',
    };
  }
};

export const queryDashboardDomainTool: NativeToolDefinition = {
  name: QUERY_DASHBOARD_DOMAIN_TOOL_NAME,
  description: 'Run a PivotSpec against a personalizable dashboard page domain entry. Same whitelist as the UI. Never accepts raw SQL. The user sees the result as a table (one row per cell: row and column labels, then each measure); you get a summary unless includeRowsForModel is true.',
  group: 'data',
  parameters: {
    type: 'object',
    properties: {
      pageId: { type: 'string', description: 'Designer page / draft id' },
      domainEntryId: { type: 'string', description: 'Declared domain entry id' },
      spec: { type: 'object', description: 'PivotSpec (rows, columns, measures, filters)' },
      [INCLUDE_ROWS_FOR_MODEL_ARG]: INCLUDE_ROWS_FOR_MODEL_PARAMETER,
    },
    required: ['pageId', 'domainEntryId', 'spec'],
  },
  execute: executeQueryDashboardDomain,
};
