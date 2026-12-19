import React, { type UIEvent } from 'react';
import { cn } from '../../../lib/utils';
import {
  ListPageToolbarScrollProvider,
  useListPageToolbarScrollContext,
} from './ListPageToolbarScrollContext';
import { ListPageToolbarScrollRoot } from './ListPageToolbarScrollHost';
import { PAGE_TOOLBAR_SINGLE_ROW_CLASS } from '../surfaceClasses';
import { injectListPageToolbarFeedback } from './injectListPageToolbarFeedback';

export type ListPageShellProps = {
  children: React.ReactNode;
  className?: string;
  'data-testid'?: string;
  /** Portal page key. Rendered as `data-page` for tests. */
  'data-page'?: string;
  /** Shell header owns the visible title. Accepted so pages can pass it without a second heading. */
  title?: string;
  /**
   * Extra grid scroll work (infinite load, `presentation.handleScrollEnd`, …).
   * Toolbar collapse is always wired by the shell — do not call `useListPageToolbarScroll` in feature hooks.
   */
  onGridScroll?: (event: UIEvent<HTMLDivElement>) => void;
};

/**
 * Canonical root for every full-height admin list (CRUD, ops lists, settings grids).
 * One provider per page: collapsing toolbar + `AppTableGrid` scroll merge via context.
 */
export function ListPageShell({
  children,
  className,
  onGridScroll,
  'data-testid': dataTestId,
  'data-page': dataPage,
}: ListPageShellProps) {
  return (
    <ListPageToolbarScrollProvider onGridScroll={onGridScroll}>
      <div
        data-testid={dataTestId}
        data-page={dataPage}
        className={cn('flex h-full min-h-0 w-full flex-col bg-white font-sans', className)}
      >
        {children}
      </div>
    </ListPageToolbarScrollProvider>
  );
}

/** @deprecated Use `ListPageShell` */
export const ListPageColumn = ListPageShell;

export type ListPageToolbarFrameProps = {
  children: React.ReactNode;
  className?: string;
  /** Auto-insert feedback actions into the page-toolbar actions cluster (default true). */
  injectFeedbackActions?: boolean;
};

/**
 * Standard list toolbar row: scroll-collapse host + `PAGE_TOOLBAR_SINGLE_ROW_CLASS`.
 * Must be a descendant of `ListPageShell` (collapse state comes from context).
 */
export function ListPageToolbarFrame({
  children,
  className,
  injectFeedbackActions = true,
}: ListPageToolbarFrameProps) {
  const scroll = useListPageToolbarScrollContext();
  const collapsed = scroll?.listToolbarCollapsed ?? false;
  const body = injectFeedbackActions ? injectListPageToolbarFeedback(children) : children;

  return (
    <ListPageToolbarScrollRoot
      collapsed={collapsed}
      className={cn(`${PAGE_TOOLBAR_SINGLE_ROW_CLASS} justify-between gap-2 lg:gap-3`, className)}
    >
      {body}
    </ListPageToolbarScrollRoot>
  );
}
