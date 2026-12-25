import { randomUUID } from 'crypto';
import type { FunctionAccessControl } from '../../../shared/api/contracts/server-functions/accessControl';
import {
  DENIED_FUNCTION_ACCESS_CONTROL,
  canAccessManagedFunction,
  normalizeFunctionAccessControl,
  parseFunctionAccessControl,
} from '../../../shared/api/contracts/server-functions/accessControl';
import { rolesHaveFunctionAccessBypass } from '../../../shared/lib/server-functions/functionAccessBypass';
import { canAccessBuilderFolder } from '../../domain/component-designer/builderFolderPermissions';
import { getUserRolesForRequest } from '../../domain/users/userRoleRepository';
import { userCanOpenDesignerPage } from '../platform/designerPageAccess.service';
import type { PivotSpec } from '../../../shared/api/contracts/data-api';
import {
  DASHBOARD_CANVAS_CONFIG_PROP,
  DASHBOARD_PERSONALIZABLE_PROP,
  parseDashboardCanvasPageConfig,
  parseDashboardCanvasPersonalization,
  type DashboardAccessPermission,
  type DashboardCanvasPageConfig,
  type DashboardCanvasPersonalization,
} from '../../../shared/api/contracts/dashboard-canvas';
import {
  assertPivotSpecInDomain,
  sanitizeCanvasPersonalization,
  sanitizeDashboardEmbedOrigins,
} from '../../../shared/lib/dashboardCanvas';
import type { DesignerDocument } from '../../../domain/component-designer/types';
import { getDesignerDraft, getDesignerDraftVersion } from '../../domain/component-designer/drafts';
import { listDesignerPublishEntriesForDraft } from '../../domain/component-designer/publishIo';
import { getDataSourcesFromSettings, type StoredDataSource } from '../../db/dataSourcesStore';
import { executePivot } from '../data-api/pivotExecute';
import { DataApiExecutor } from '../data-api/dataApiExecutor';
import { listEdgeModels } from '../data-api/edgeModelStore';
import { listEdgeApiDefinitions } from '../data-api/edgeApiStore';
import {
  getDashboardPageAccessModel,
  getDashboardSnapshotModel,
  getDashboardWidgetCommentModel,
} from '../../domain/dashboard-canvas/dashboardCanvasSequelizeModels';
import { renderPivotSnapshotPdf, renderPivotSnapshotPng, renderPivotSnapshotText } from './dashboardCanvasRender';
import {
  normalizeDashboardLayoutPayload,
  type DashboardLayoutPreference,
} from '../../../shared/lib/userDashboardLayout';
import {
  getMyDashboardLayout,
  updateMyDashboardLayout,
} from '../attributes/dashboardLayout.service';
import type { ActorContext } from '../../types/requestContext';
import { HttpError } from '../../errors/HttpError';
import { findModelDataSource } from '../../db/findModelDataSource';
import { OPS_EDGE_MODEL_DATA_SOURCE_ID } from '../../../core/runtime/runtimePaths';
import { OPS_DASHBOARD_MODELS, isOpsDashboardPageKey } from '../../../shared/lib/opsDashboardCatalog';

const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

export const readPageConfigFromDocument = (document: DesignerDocument): DashboardCanvasPageConfig => {
  const root = document.nodes[document.rootNodeId];
  const parsed = parseDashboardCanvasPageConfig(root?.props?.[DASHBOARD_CANVAS_CONFIG_PROP]);
  const personalizable = root?.props?.[DASHBOARD_PERSONALIZABLE_PROP] === true || parsed.personalizable;
  return { ...parsed, personalizable };
};

/** Installed and shipped dashboards have a published snapshot but no editable draft. */
const readPublishedDashboardPage = (pageId: string) => {
  const published = listDesignerPublishEntriesForDraft(pageId)[0]?.entry;
  return published ? getDesignerDraftVersion(published.draftId, published.publishedVersion) : null;
};

type DashboardPageIdentity = { draftId: string; accessKey: string; folder?: string; createdBy?: string };

/**
 * The lookups above also find a page by name, folder path or other letter case. Access is decided on
 * the ids of the page they find, and only those ids are accepted, so an alias cannot dodge a rule.
 * The canvas sends the document id, so that is the key of the access row.
 */
const identifyDashboardPage = (pageId: string): DashboardPageIdentity | null => {
  const page = getDesignerDraft(pageId) ?? readPublishedDashboardPage(pageId);
  if (!page?.document) return null;
  const accessKey = page.document.id;
  const draftId = page.id ?? accessKey;
  if (pageId !== accessKey && pageId !== draftId) return null;
  return { draftId, accessKey, folder: page.folder, createdBy: page.metadata?.createdBy };
};

const isOpsPage = (page: DashboardPageIdentity): boolean => (
  isOpsDashboardPageKey(page.draftId) || isOpsDashboardPageKey(page.accessKey)
);

const readAccessOfPage = async (page: DashboardPageIdentity) => (
  await readPageAccess(page.accessKey)
    ?? (page.draftId === page.accessKey ? null : await readPageAccess(page.draftId))
);

export const loadDashboardPage = (pageId: string): { document: DesignerDocument; config: DashboardCanvasPageConfig } => {
  const draft = getDesignerDraft(pageId) ?? readPublishedDashboardPage(pageId);
  if (!draft?.document) {
    throw new HttpError(404, 'Dashboard page was not found.');
  }
  return {
    document: draft.document,
    config: readPageConfigFromDocument(draft.document),
  };
};

export const collectDeveloperWidgetNodeIds = (document: DesignerDocument): Set<string> => {
  const ids = new Set<string>();
  for (const node of Object.values(document.nodes)) {
    const palette = typeof node.props?._designerPaletteItemId === 'string'
      ? node.props._designerPaletteItemId
      : (typeof node.props?.paletteItemId === 'string' ? node.props.paletteItemId : '');
    if (
      palette
      && palette !== 'viz.dashboard-canvas'
      && (
        palette.startsWith('viz.')
        || palette === 'content.stat-trend'
        || palette === 'heroui.data-grid'
        || palette.startsWith('content.')
      )
    ) {
      ids.add(node.id);
    }
  }
  return ids;
};

const emptyHomeLayout = (): DashboardLayoutPreference => ({
  layoutMode: 'masonry',
  widgetOrder: [],
  hiddenWidgets: [],
  widgetSizes: {},
  widgetChrome: {},
  homeShortcuts: [],
  pageCanvases: {},
});

export const readCanvasPersonalization = async (
  userId: number,
  pageId: string,
  config: DashboardCanvasPageConfig,
  developerNodeIds: ReadonlySet<string>,
): Promise<DashboardCanvasPersonalization> => {
  const raw = await getMyDashboardLayout(userId);
  const layout = normalizeDashboardLayoutPayload(raw.body.layout) ?? emptyHomeLayout();
  return sanitizeCanvasPersonalization(config, layout.pageCanvases?.[pageId], developerNodeIds);
};

export const writeCanvasPersonalization = async (
  actor: ActorContext,
  userId: number,
  pageId: string,
  config: DashboardCanvasPageConfig,
  developerNodeIds: ReadonlySet<string>,
  next: unknown,
): Promise<DashboardCanvasPersonalization> => {
  const sanitized = sanitizeCanvasPersonalization(config, next, developerNodeIds);
  const raw = await getMyDashboardLayout(userId);
  const layout = normalizeDashboardLayoutPayload(raw.body.layout) ?? emptyHomeLayout();
  await updateMyDashboardLayout(actor, userId, {
    ...layout,
    pageCanvases: {
      ...(layout.pageCanvases ?? {}),
      [pageId]: sanitized,
    },
  });
  return sanitized;
};

const resolveDomainDataSource = (
  entry: DashboardCanvasPageConfig['domain'][number],
  sources: StoredDataSource[],
): StoredDataSource => {
  const ref = entry.dataSourceRef;
  const id = typeof ref === 'string'
    ? ref
    : isRecord(ref) && typeof ref.id === 'string'
      ? ref.id
      : isRecord(ref) && typeof ref.dataSourceId === 'string'
        ? ref.dataSourceId
        : '';
  const source = sources.find((item) => item.id === id);
  if (!source) {
    throw new HttpError(400, 'Domain entry data source is not configured.');
  }
  return source;
};

export type DashboardPrincipal = {
  userId: number | null;
  email?: string | null;
  roles?: string[];
  isAdmin?: boolean;
};

/** A caller that names no principal acts as `actorUserId`, with the roles that user holds now. */
const resolvePivotPrincipal = async (input: {
  principal?: DashboardPrincipal;
  actorUserId?: number | null;
}): Promise<DashboardPrincipal> => {
  if (input.principal) return input.principal;
  const userId = input.actorUserId ?? null;
  const roles = userId ? await getUserRolesForRequest(userId) : [];
  return { userId, roles, isAdmin: roles.includes('ADMIN') };
};

const assertMayCallDataApi = (principal: DashboardPrincipal, accessControl: unknown): void => {
  const roles = principal.roles ?? [];
  if (rolesHaveFunctionAccessBypass(roles)) return;
  if (!canAccessManagedFunction(
    { ...principal, roles, isAuthenticated: Boolean(principal.userId) },
    parseFunctionAccessControl(accessControl),
  )) {
    throw new HttpError(403, 'You do not have access to the data of this widget.');
  }
};

export const executeDashboardDomainPivot = async (input: {
  pageId: string;
  domainEntryId: string;
  spec: unknown;
  policyContextKey: string;
  settingsPath: string;
  actorUserId?: number | null;
  principal?: DashboardPrincipal;
}): Promise<Record<string, unknown>> => {
  const { config } = loadDashboardPage(input.pageId);
  const entry = config.domain.find((item) => item.id === input.domainEntryId);
  if (!entry) {
    throw new HttpError(400, 'Domain entry is not declared on this page.');
  }
  const spec = input.spec as PivotSpec;
  assertPivotSpecInDomain(config, input.domainEntryId, spec);
  const sources = getDataSourcesFromSettings(input.settingsPath);
  // The shipped Insights pages pin one machine's data source and model ids; the catalog names the live ones.
  const opsModel = isOpsDashboardPageKey(input.pageId)
    ? OPS_DASHBOARD_MODELS.find((model) => model.id === entry.id)
    : undefined;
  const dataSource = (opsModel && findModelDataSource(sources, OPS_EDGE_MODEL_DATA_SOURCE_ID))
    ?? resolveDomainDataSource(entry, sources);
  const models = listEdgeModels();
  const published = opsModel
    ? models.find((model) => model.id === opsModel.edgeModelId)
    : models.find((model) => (
      model.dataSourceId === dataSource.id
      && isRecord(entry.dataSourceRef) && entry.dataSourceRef.edgeModelId === model.id
    )) ?? models.find((model) => model.dataSourceId === dataSource.id);
  const definitions = published
    ? listEdgeApiDefinitions().filter((item) => item.edgeModelId === published.id)
    : [];
  const definition = definitions.find((item) => item.operations.some((operation) => operation.kind === 'pivot'))
    ?? definitions[0];
  const pivotOp = definition?.operations.find((operation) => operation.kind === 'pivot');
  if (definition) {
    assertMayCallDataApi(await resolvePivotPrincipal(input), definition.accessControl);
  }

  if (definition && pivotOp) {
    const executor = new DataApiExecutor({ getDataSources: () => sources });
    return executor.execute({
      edgeApiDefinitionId: definition.id,
      operationId: pivotOp.id,
      body: spec,
      actorUserId: input.actorUserId ?? null,
      skipPublishCheck: true,
    });
  }

  return executePivot({
    spec,
    dataSource,
    policyContextKey: input.policyContextKey,
  }) as unknown as Record<string, unknown>;
};

export const listWidgetComments = async (pageId: string, widgetNodeId: string) => {
  const model = getDashboardWidgetCommentModel();
  const rows = await model.findAll({
    where: { pageId, widgetNodeId },
    order: [['created_at', 'ASC']],
  });
  return rows.map((row) => ({
    id: row.id,
    pageId: row.pageId,
    widgetNodeId: row.widgetNodeId,
    authorId: Number(row.authorId),
    body: row.body,
    createdAt: row.createdAt?.toISOString() ?? new Date().toISOString(),
  }));
};

export const addWidgetComment = async (input: {
  pageId: string;
  widgetNodeId: string;
  authorId: number;
  body: string;
}) => {
  const body = input.body.trim();
  if (!body) {
    throw new HttpError(400, 'Comment body is required.');
  }
  const model = getDashboardWidgetCommentModel();
  const row = await model.create({
    pageId: input.pageId,
    widgetNodeId: input.widgetNodeId,
    authorId: input.authorId,
    body,
    createdAt: new Date(),
  });
  return {
    id: row.id,
    pageId: row.pageId,
    widgetNodeId: row.widgetNodeId,
    authorId: Number(row.authorId),
    body: row.body,
    createdAt: row.createdAt?.toISOString() ?? new Date().toISOString(),
  };
};

export const readPageAccess = async (pageId: string) => {
  const model = getDashboardPageAccessModel();
  const row = await model.findByPk(pageId);
  if (!row) {
    return null;
  }
  let accessControl: FunctionAccessControl | null = null;
  if (row.accessControl) {
    try {
      accessControl = parseFunctionAccessControl(JSON.parse(row.accessControl));
    } catch {
      // A broken list must not read as "no list".
      accessControl = DENIED_FUNCTION_ACCESS_CONTROL;
    }
  }
  return {
    pageId: row.pageId,
    accessControl,
    accessPermission: (row.accessPermission === 'personalize' ? 'personalize' : 'view') as DashboardAccessPermission,
    ownerUserId: Number(row.ownerUserId),
    embedAllowedOrigins: row.embedAllowedOrigins
      ? row.embedAllowedOrigins.split('\n').map((item) => item.trim()).filter(Boolean)
      : [],
  };
};

export const upsertPageAccess = async (input: {
  pageId: string;
  accessControl: FunctionAccessControl;
  accessPermission: DashboardAccessPermission;
  ownerUserId: number;
  embedAllowedOrigins?: string[];
  actorUserId: number;
}) => {
  const model = getDashboardPageAccessModel();
  const existing = await model.findByPk(input.pageId);
  const now = new Date();
  await model.upsert({
    pageId: input.pageId,
    accessControl: JSON.stringify(normalizeFunctionAccessControl(input.accessControl)),
    accessPermission: input.accessPermission,
    ownerUserId: existing ? Number(existing.ownerUserId) : input.ownerUserId,
    embedAllowedOrigins: sanitizeDashboardEmbedOrigins(input.embedAllowedOrigins ?? []).join('\n') || null,
    createdAt: existing?.createdAt ?? now,
    createdBy: existing?.createdBy ?? input.actorUserId,
    updatedAt: now,
    updatedBy: input.actorUserId,
  });
  return readPageAccess(input.pageId);
};

/** The person who made the page, as the draft records them (the email of the account). */
const isDashboardPageAuthor = (page: DashboardPageIdentity, principal: DashboardPrincipal): boolean => {
  const author = page.createdBy?.trim().toLowerCase();
  const email = principal.email?.trim().toLowerCase();
  return Boolean(principal.userId && author && email && author === email);
};

/** A page that is not shared is for those who may open a route that shows it, and those who build it. */
const canOpenUnsharedDashboard = async (page: DashboardPageIdentity, principal: DashboardPrincipal): Promise<boolean> => {
  if (!principal.userId) return false;
  const roles = principal.roles ?? [];
  if (rolesHaveFunctionAccessBypass(roles) || isDashboardPageAuthor(page, principal)) return true;
  if (canAccessBuilderFolder(page.folder, roles)) return true;
  return userCanOpenDesignerPage(page.draftId, {
    userId: principal.userId,
    email: principal.email ?? '',
    role: roles[0] ?? '',
    roles,
  });
};

/**
 * Sharing gives the page to others: ADMIN, the owner of the access row, or before there is one the
 * author. Returns the key of the access row.
 */
export const assertMayManageDashboardSharing = async (
  pageId: string,
  principal: DashboardPrincipal,
): Promise<string> => {
  const page = identifyDashboardPage(pageId);
  if (!page) {
    throw new HttpError(404, 'Dashboard page was not found.');
  }
  if (principal.isAdmin) return page.accessKey;
  if (!principal.userId || isOpsPage(page)) {
    throw new HttpError(403, 'Only an administrator can change the sharing of this page.');
  }
  const existing = await readAccessOfPage(page);
  const allowed = existing
    ? existing.ownerUserId === principal.userId
    : isDashboardPageAuthor(page, principal);
  if (!allowed) {
    throw new HttpError(403, 'Only the page owner can change sharing.');
  }
  return page.accessKey;
};

export const assertDashboardPageAccess = async (input: DashboardPrincipal & {
  pageId: string;
  wantPersonalize?: boolean;
}): Promise<{ permission: DashboardAccessPermission; publicVisitor: boolean }> => {
  const page = identifyDashboardPage(input.pageId);
  if (!page) {
    throw input.userId
      ? new HttpError(404, 'Dashboard page was not found.')
      : new HttpError(401, 'Authentication is required.');
  }
  // The Insights pages show accounts, sign-ins and logs. No sharing opens them.
  if (isOpsPage(page) && !input.isAdmin) {
    throw input.userId
      ? new HttpError(403, 'This dashboard is open to administrators only.')
      : new HttpError(401, 'Authentication is required.');
  }
  const access = await readAccessOfPage(page);
  if (!access?.accessControl) {
    if (!input.userId) {
      throw new HttpError(401, 'Authentication is required.');
    }
    if (!(await canOpenUnsharedDashboard(page, input))) {
      throw new HttpError(403, 'This dashboard is not shared with you.');
    }
    return { permission: 'personalize', publicVisitor: false };
  }
  const allowed = canAccessManagedFunction(
    {
      isAuthenticated: Boolean(input.userId),
      isAdmin: input.isAdmin,
      userId: input.userId,
      email: input.email,
      roles: input.roles,
    },
    access.accessControl,
  );
  if (!allowed) {
    throw new HttpError(403, 'This dashboard is not shared with you.');
  }
  const publicVisitor = !input.userId && access.accessControl.accessMode === 'public';
  if (input.wantPersonalize && access.accessPermission !== 'personalize') {
    throw new HttpError(403, 'Personalization is not allowed on this shared dashboard.');
  }
  return {
    permission: access.accessPermission,
    publicVisitor,
  };
};

export const saveDashboardSnapshot = async (input: {
  pageId: string;
  createdBy: number;
  payload: unknown;
  expiresAt?: string | null;
}) => {
  const model = getDashboardSnapshotModel();
  const id = randomUUID();
  const row = await model.create({
    id,
    pageId: input.pageId,
    renderedPayload: JSON.stringify(input.payload),
    createdBy: input.createdBy,
    createdAt: new Date(),
    expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
  });
  return {
    id: row.id,
    pageId: row.pageId,
    createdAt: row.createdAt?.toISOString() ?? new Date().toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
};

export const readDashboardSnapshot = async (id: string) => {
  const model = getDashboardSnapshotModel();
  const row = await model.findByPk(id);
  if (!row) {
    throw new HttpError(404, 'Snapshot was not found.');
  }
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
    throw new HttpError(410, 'This snapshot has expired.');
  }
  return {
    id: row.id,
    pageId: row.pageId,
    payload: JSON.parse(row.renderedPayload) as unknown,
    createdBy: Number(row.createdBy),
    createdAt: row.createdAt?.toISOString() ?? new Date().toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
};

export { parseDashboardCanvasPersonalization, renderPivotSnapshotPdf, renderPivotSnapshotPng, renderPivotSnapshotText };
