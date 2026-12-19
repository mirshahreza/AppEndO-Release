import * as React from 'react';

import { cn } from '../../../lib/utils';
import { shouldDeferShellAnchorNavigationToBrowser } from '../../routing/shellAnchorClick';

export type ShellClientLinkProps = Omit<React.ComponentPropsWithoutRef<'a'>, 'href' | 'onNavigate'> & {
  href: string;
  onNavigate?: (href: string) => void;
};

export const ShellClientLink = React.forwardRef<HTMLAnchorElement, ShellClientLinkProps>(
  ({ className, href, onClick, onNavigate, ...props }, ref) => (
    <a
      ref={ref}
      href={href}
      className={cn('outline-none focus-visible:ring-2 focus-visible:ring-primary-500', className)}
      onClick={(event) => {
        onClick?.(event);
        if (shouldDeferShellAnchorNavigationToBrowser(event) || !onNavigate) {
          return;
        }
        event.preventDefault();
        onNavigate(href);
      }}
      {...props}
    />
  ),
);
ShellClientLink.displayName = 'ShellClientLink';