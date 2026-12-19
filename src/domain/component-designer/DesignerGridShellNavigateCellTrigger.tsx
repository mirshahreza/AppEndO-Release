import React from 'react';
import { useLocation } from 'react-router-dom';

import { useOptionalPlatformMount } from '../../app/platform/PlatformMountContext';
import { NativeButton } from '../../shared/ui/NativeButton';
import { ShellClientLink } from '../../shared/ui/shell/ShellClientLink';
import { resolveDesignerGridColumnNavigateHref } from './bindingGridRowActionRuntime';
import type { DesignerDataGridColumn } from './designerDataGridColumns';

export type DesignerGridShellNavigateCellTriggerProps = {
  row: Record<string, unknown>;
  column: DesignerDataGridColumn;
  designerStore?: Record<string, unknown>;
  className?: string;
  onInvoke: () => void;
  children: React.ReactNode;
  stopPropagation?: boolean;
};

/** Clickable grid cell: SPA navigate on plain click; real href for Ctrl/Cmd+click new tab. */
export const DesignerGridShellNavigateCellTrigger: React.FC<DesignerGridShellNavigateCellTriggerProps> = ({
  row,
  column,
  designerStore,
  className,
  onInvoke,
  children,
  stopPropagation = true,
}) => {
  const { pathname } = useLocation();
  const mountPathPrefix = useOptionalPlatformMount()?.pathPrefix ?? null;
  const href = resolveDesignerGridColumnNavigateHref(
    row,
    column.cellClickBehavior,
    pathname,
    mountPathPrefix,
    designerStore,
  );
  if (href) {
    return (
      <ShellClientLink
        href={href}
        className={className}
        onClick={stopPropagation ? (event) => event.stopPropagation() : undefined}
        onNavigate={onInvoke}
      >
        {children}
      </ShellClientLink>
    );
  }
  return (
    <NativeButton type="button" onClick={onInvoke} className={className}>
      {children}
    </NativeButton>
  );
};