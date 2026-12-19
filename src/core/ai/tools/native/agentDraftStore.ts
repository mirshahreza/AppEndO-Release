import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';
import type { DesignerBindingDefinition, DesignerDocument } from '../../../../domain/component-designer/types';
import type { DiffZone } from '../../../../shared/lib/endo/diffZones';

/** Optional portal menu intent — applied after the layout draft is saved (Phase 56). */
export type ComponentLayoutMenuEntry = {
  portalSegment: string;
  navLabel: string;
  path?: string;
  /** Designer identity `folder/name` — experience pageKey collapses to the name slug. */
  pageKey: string;
  loaderRef?: string;
};

export type ComponentLayoutDraft = {
  kind: 'component_layout';
  id: string;
  layoutId: string;
  name: string;
  folder: string;
  description?: string;
  document: DesignerDocument;
  bindingDefinitions: Record<string, DesignerBindingDefinition>;
  baseLayoutId?: string;
  /** Snapshot before the latest designer mutation — used for proposal preview deltas. */
  previousDocument?: DesignerDocument;
  /** When set, apply adds this page to the portal menu (DesignerAddToMenuButton parity). */
  menuEntry?: ComponentLayoutMenuEntry;
};

export type ServerFunctionDraft = {
  kind: 'server_function';
  id: string;
  functionId: string;
  name: string;
  folder?: string;
  method?: string;
  path?: string;
  testPayload?: string;
  source: string;
  /** Baseline source before this draft — for proposal diff preview (UX-7). */
  beforeSource?: string;
  baseFunctionId?: string;
  operation?: 'create' | 'update';
};

export type FilePatchDraft = {
  kind: 'file_patch';
  id: string;
  path: string;
  content: string;
  beforeContent?: string;
  beforeHash?: string;
  diffZones?: DiffZone[];
};

type GitCommitDraft = {
  kind: 'git_commit';
  id: string;
  message: string;
  stageAll?: boolean;
  paths?: string[];
};

type GitCheckoutDraft = {
  kind: 'git_checkout';
  id: string;
  target: string;
};

type GitBranchDraft = {
  kind: 'git_branch';
  id: string;
  branchName: string;
  startPoint?: string;
  checkout?: boolean;
};

export type GitOperationDraft = GitCommitDraft | GitCheckoutDraft | GitBranchDraft;

/** Plan mode — a GitHub issue to create (no issueNumber) or rewrite (issueNumber). */
export type GithubIssueDraft = {
  kind: 'github_issue';
  id: string;
  issueNumber?: number;
  title: string;
  body: string;
  labels: string[];
  parentIssueNumber?: number;
};

export type DashboardWidgetDraft = {
  kind: 'dashboard_widget';
  id: string;
  pageId: string;
  widget: unknown;
};

export type AgentDraft =
  | ComponentLayoutDraft
  | ServerFunctionDraft
  | FilePatchDraft
  | GitOperationDraft
  | GithubIssueDraft
  | DashboardWidgetDraft;

/**
 * #201 — drafts are scoped per agent run. Every orchestrator run executes inside
 * `runWithAgentDraftScope(scopeId, fn)`, so two runs (two users, two chats) never see or
 * clear each other's drafts. Code outside any run (unit tests, scripts) uses the default scope.
 */
const DEFAULT_DRAFT_SCOPE = 'default';
const MAX_RETAINED_SCOPES = 64;
const draftScopes = new Map<string, Map<string, AgentDraft>>();
/** Bumped on every draft change in a scope — lets verify tools know what they checked. */
const draftRevisions = new Map<string, number>();
const draftScopeStorage = new AsyncLocalStorage<string>();

const getScopeDrafts = (scopeId: string): Map<string, AgentDraft> => {
  let scoped = draftScopes.get(scopeId);
  if (!scoped) {
    scoped = new Map<string, AgentDraft>();
    draftScopes.set(scopeId, scoped);
    while (draftScopes.size > MAX_RETAINED_SCOPES) {
      const oldest = [...draftScopes.keys()].find((key) => key !== DEFAULT_DRAFT_SCOPE && key !== scopeId);
      if (!oldest) break;
      draftScopes.delete(oldest);
    }
  }
  return scoped;
};

/** Scope id of the current agent run (or `default` outside a run). */
export const getActiveAgentDraftScopeId = (): string => draftScopeStorage.getStore() ?? DEFAULT_DRAFT_SCOPE;

const currentDrafts = (): Map<string, AgentDraft> => getScopeDrafts(getActiveAgentDraftScopeId());

/** Run `fn` with its own draft store; drafts written inside are invisible to other scopes. */
export const runWithAgentDraftScope = <T>(scopeId: string, fn: () => T): T => (
  draftScopeStorage.run(scopeId.trim() || DEFAULT_DRAFT_SCOPE, fn)
);

/** #31 — the current run's drafts, saved with a run that waits for the user's approval. */
export const snapshotAgentDrafts = (): AgentDraft[] => [...currentDrafts().values()];

/** #31 — puts a resumed run's saved drafts back into its scope. */
export const restoreAgentDrafts = (drafts: AgentDraft[]): void => {
  const scoped = currentDrafts();
  for (const draft of drafts) scoped.set(draft.id, draft);
  bumpRevision();
};

/** Drop a finished run's drafts. */
export const releaseAgentDraftScope = (scopeId: string): void => {
  if (scopeId !== DEFAULT_DRAFT_SCOPE) {
    draftScopes.delete(scopeId);
    draftRevisions.delete(scopeId);
  }
};

export const createDraftId = (): string => randomUUID();

const bumpRevision = (): void => {
  const scopeId = getActiveAgentDraftScopeId();
  draftRevisions.set(scopeId, (draftRevisions.get(scopeId) ?? 0) + 1);
};

/** Current draft revision of the active scope (#201 verify loop). */
export const getAgentDraftRevision = (): number => draftRevisions.get(getActiveAgentDraftScopeId()) ?? 0;

export const putAgentDraft = (draft: AgentDraft): AgentDraft => {
  currentDrafts().set(draft.id, draft);
  bumpRevision();
  return draft;
};

export const getAgentDraft = (id: string): AgentDraft | undefined => currentDrafts().get(id);

export const listAgentDrafts = (): AgentDraft[] => [...currentDrafts().values()];

/** Latest pending file draft for a path in the current scope (#201 — stacked edits). */
export const findLatestFilePatchDraft = (relativePath: string): FilePatchDraft | undefined => {
  const matches = listAgentDrafts().filter((draft): draft is FilePatchDraft => (
    draft.kind === 'file_patch' && draft.path === relativePath
  ));
  return matches[matches.length - 1];
};

export const findServerFunctionDraftByFunctionId = (
  functionId: string,
): ServerFunctionDraft | undefined => {
  const normalizedId = functionId.trim();
  if (!normalizedId) return undefined;

  return listAgentDrafts().find((draft): draft is ServerFunctionDraft => (
    (draft.kind === 'server_function' || draft.kind === 'edge_function')
    && draft.functionId === normalizedId
  ));
};

/** Replace an existing server-function draft for the same functionId instead of accumulating duplicates. */
export const upsertServerFunctionDraft = (draft: ServerFunctionDraft): ServerFunctionDraft => {
  const existing = findServerFunctionDraftByFunctionId(draft.functionId);
  if (existing) {
    const updated: ServerFunctionDraft = { ...draft, id: existing.id };
    currentDrafts().set(existing.id, updated);
    bumpRevision();
    return updated;
  }

  currentDrafts().set(draft.id, draft);
  bumpRevision();
  return draft;
};

/** Clears the current run's drafts only — never another run's. */
export const clearAgentDrafts = (): void => {
  currentDrafts().clear();
  bumpRevision();
};
