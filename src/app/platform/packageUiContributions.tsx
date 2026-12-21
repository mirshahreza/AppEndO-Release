import React, { useMemo } from 'react';
import type { ReactNode } from 'react';

import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import type { ShellHeaderOverride } from '../../layouts/adminShell/mergeShellHeaderModule';
import { useShellHeaderOverride } from '../../layouts/adminShell/ShellHeaderOverrideContext';
import { useToolbarFieldFiltersMode } from '../../shared/lib/useToolbarFieldFiltersMode';
import { TEXT_SECONDARY_CLASS } from '../../shared/ui/neutralTones';
import { ToolbarRefreshButton, ToolbarRefreshWithListCount } from '../../shared/ui';

/**
 * Package-agnostic UI slots. A package registers contributions at runtime.
 * Screens keep working when nothing is registered.
 */

export type AvatarCaptionUser = {
  id: number;
  username: string;
  avatar_username?: string | null;
  membership_username?: string | null;
};

export type AvatarCaption = {
  text: string;
  className: string;
};

export type AvatarCaptionContribution = {
  resolve: (user: AvatarCaptionUser) => AvatarCaption;
};

export type PageShellHeaderInput = {
  pageKey: string;
  cultureId?: string;
  t: TranslationFn | undefined;
  fallbackLabel: string;
  icon?: string;
};

export type PageShellHeaderContribution = {
  buildOverride: (input: PageShellHeaderInput) => ShellHeaderOverride | null;
};

export type ListToolbarChrome = {
  quickSearchVisible: boolean;
  refreshInFiltersCluster: boolean;
};

export type ListToolbarRefreshProps = {
  listTotalCount?: number;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  separatorBefore?: boolean;
};

export type ListToolbarActionsProps = {
  helpPageKey?: string;
  actionsLeading?: ReactNode;
  filterToggle?: ReactNode;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  listTotalCount?: number;
};

export type ListToolbarFilterToggleProps = {
  active: boolean;
  onToggle: () => void;
};

export type ListToolbarContribution = {
  pageKey: string;
  storageKeyPrefix: string;
  resolveChrome: (input: {
    hasFilterModeSwitch: boolean;
    filterModeActive: boolean;
    refreshEnabled: boolean;
  }) => ListToolbarChrome;
  RefreshControl: React.ComponentType<ListToolbarRefreshProps>;
  ActionsCluster: React.ComponentType<ListToolbarActionsProps>;
  FilterToggle: React.ComponentType<ListToolbarFilterToggleProps>;
  FilterPanel: React.ComponentType<{ children: ReactNode }>;
};

export type PackageUiContributions = {
  avatarCaption?: AvatarCaptionContribution;
  pageShellHeader?: PageShellHeaderContribution;
  listToolbars?: readonly ListToolbarContribution[];
};

const DEFAULT_FILTER_PREFIX = 'ui.listFieldFilters.';

let avatarCaption: AvatarCaptionContribution | null = null;
let pageShellHeader: PageShellHeaderContribution | null = null;
const listToolbars = new Map<string, ListToolbarContribution>();

export function registerPackageUiContributions(next: PackageUiContributions): void {
  if (next.avatarCaption) {
    avatarCaption = next.avatarCaption;
  }
  if (next.pageShellHeader) {
    pageShellHeader = next.pageShellHeader;
  }
  for (const toolbar of next.listToolbars ?? []) {
    listToolbars.set(toolbar.pageKey, toolbar);
  }
}

export function resetPackageUiContributionsForTests(): void {
  avatarCaption = null;
  pageShellHeader = null;
  listToolbars.clear();
}

function defaultAvatarCaption(user: AvatarCaptionUser): AvatarCaption {
  const text = user.username?.trim() || String(user.id) || '—';
  return { text, className: TEXT_SECONDARY_CLASS };
}

export function resolveAvatarCaption(user: AvatarCaptionUser): AvatarCaption {
  return avatarCaption?.resolve(user) ?? defaultAvatarCaption(user);
}

export function getListToolbarContribution(pageKey: string): ListToolbarContribution | null {
  return listToolbars.get(pageKey) ?? null;
}

export function useListPageFieldFilters(
  pageKey: string,
  onHidden?: () => void,
): { filtersVisible: boolean; toggleFilters: () => void } {
  const contribution = getListToolbarContribution(pageKey);
  const mode = useToolbarFieldFiltersMode(
    pageKey,
    contribution?.storageKeyPrefix ?? DEFAULT_FILTER_PREFIX,
    onHidden,
  );
  if (!contribution) {
    return { filtersVisible: false, toggleFilters: () => {} };
  }
  return {
    filtersVisible: mode.fieldFiltersVisible,
    toggleFilters: mode.toggleFieldFilters,
  };
}

export function resolveListToolbarChrome(
  pageKey: string,
  input: {
    hasFilterModeSwitch: boolean;
    filterModeActive: boolean;
    refreshEnabled: boolean;
  },
): ListToolbarChrome {
  const contribution = getListToolbarContribution(pageKey);
  if (!contribution) {
    return { quickSearchVisible: true, refreshInFiltersCluster: true };
  }
  return contribution.resolveChrome(input);
}

export const DefaultListToolbarRefreshControl: React.FC<ListToolbarRefreshProps> = ({
  listTotalCount,
  onRefresh,
  isRefreshing = false,
  separatorBefore = false,
}) => {
  if (!onRefresh) {
    return null;
  }
  if (typeof listTotalCount === 'number' && Number.isFinite(listTotalCount)) {
    return (
      <ToolbarRefreshWithListCount
        count={listTotalCount}
        onClick={onRefresh}
        isRefreshing={isRefreshing}
        separatorBefore={separatorBefore}
      />
    );
  }
  return (
    <ToolbarRefreshButton
      onClick={onRefresh}
      isRefreshing={isRefreshing}
      separatorBefore={separatorBefore}
    />
  );
};

export const DefaultListToolbarActionsCluster: React.FC<ListToolbarActionsProps> = ({
  actionsLeading,
  onRefresh,
  isRefreshing,
  listTotalCount,
}) => (
  <>
    {actionsLeading}
    <DefaultListToolbarRefreshControl
      listTotalCount={listTotalCount}
      onRefresh={onRefresh}
      isRefreshing={isRefreshing}
      separatorBefore={Boolean(actionsLeading)}
    />
  </>
);

export function usePageShellHeader(input: PageShellHeaderInput): void {
  const override = useMemo(
    () => pageShellHeader?.buildOverride(input) ?? null,
    [
      input.cultureId,
      input.fallbackLabel,
      input.icon,
      input.pageKey,
      input.t,
    ],
  );
  useShellHeaderOverride(override);
}
