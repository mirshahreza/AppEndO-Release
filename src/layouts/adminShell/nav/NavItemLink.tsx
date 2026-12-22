import React from 'react';
import { isVerticalPortalPath } from '../../../app/platform/clientVerticalExtension';
import { useOptionalPlatformConfig } from '../../../app/platform/PlatformConfigProvider';
import {
  prefetchDesignerPageDraftByPageKey,
  warmVerticalProductDesignerPublishedPageChunk,
} from '../../../app/platform/prefetchDesignerPageDraft';
import { preloadStudioPageChunk } from '../../../app/routes/studioPageChunkPreload';
import { cn } from '../../../lib/utils';

type NavItemLinkProps = {
  path: string;
  pageKey?: string;
  onNavigate: (path: string) => void;
  /** Pointer/focus warmup (e.g. route chunk prefetch) — does not navigate. */
  onWarmPointer?: () => void;
  className?: string;
  title?: string;
  'aria-current'?: React.AriaAttributes['aria-current'];
  draggable?: boolean;
  onDragStart?: React.DragEventHandler<HTMLAnchorElement>;
  children: React.ReactNode;
} & Record<string, string | undefined>;

/** SPA nav link: renders a standard `<a href>`; client-routes on primary click. */
export const NavItemLink: React.FC<NavItemLinkProps> = ({
  path,
  pageKey,
  onNavigate,
  onWarmPointer,
  className,
  title,
  'aria-current': ariaCurrent,
  draggable,
  onDragStart,
  children,
  ...rest
}) => {
  const platform = useOptionalPlatformConfig();
  const warm = () => {
    onWarmPointer?.();
    if (!platform || !pageKey) {
      return;
    }
    if (typeof window !== 'undefined' && isVerticalPortalPath(window.location.pathname)) {
      warmVerticalProductDesignerPublishedPageChunk();
      prefetchDesignerPageDraftByPageKey(platform.config, pageKey);
      return;
    }
    preloadStudioPageChunk(platform.config, platform.version, pageKey);
  };
  return (
  <a
    {...rest}
    href={path}
    title={title}
    aria-current={ariaCurrent}
    draggable={draggable}
    onDragStart={onDragStart}
    className={cn(className)}
    onPointerEnter={warm}
    onFocus={warm}
    onClick={(event) => {
      if (
        event.defaultPrevented
        || event.metaKey
        || event.ctrlKey
        || event.shiftKey
        || event.altKey
        || event.button !== 0
      ) {
        return;
      }

      event.preventDefault();
      onNavigate(path);
    }}
  >
    {children}
  </a>
  );
};
